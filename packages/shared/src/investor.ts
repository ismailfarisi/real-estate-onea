import type { PropertyType } from './enums.js';
import { formatDay } from './dates.js';
import type { Lang } from './languages.js';
import { grossYield } from './market.js';

/**
 * The investor side: profiles, figures and reports. Every figure is worked out here, by code, and
 * carries where it came from and when. A model may put the figures into sentences; it never makes one.
 */
export const INVESTOR_STAGES = ['any', 'ready', 'off_plan'] as const;
export type InvestorStage = (typeof INVESTOR_STAGES)[number];
export const REPORT_STATES = ['waiting', 'sent', 'rejected'] as const;
export type ReportState = (typeof REPORT_STATES)[number];
export const MARKET_FIGURE_KINDS = ['service_charge', 'rent', 'sale_psf'] as const;
export type MarketFigureKind = (typeof MARKET_FIGURE_KINDS)[number];
/** A rent or a price level someone typed in is used for this long. */
export const FIGURE_MAX_AGE_DAYS = 548;
/** The most homes one report compares. */
export const REPORT_MAX_ITEMS = 6;

export interface InvestorProfile {
  budgetMin?: number | null;
  budgetMax?: number | null;
  /** Gross yield they want, in percent a year. */
  targetYield?: number | null;
  /** Area addresses; none means anywhere. */
  areas: string[];
  types: PropertyType[];
  minBeds?: number | null;
  maxBeds?: number | null;
  stage: InvestorStage;
  /** How long they plan to keep it, in years. */
  holdYears?: number | null;
}

/** A figure with its source and date. asOf is a day (2027-05-03). */
export interface Sourced { value: number; source: string; asOf: string }
export type FigureKey = 'price' | 'psf' | 'area_psf' | 'rent' | 'gross_yield' | 'service_rate' | 'service_year' | 'net_yield' | 'price_change' | 'handover' | 'payment_plan';
export interface Figure {
  key: FigureKey;
  /** null: not on record. It is said so, never filled in. */
  value: number | null;
  text?: string;
  source: string | null;
  asOf: string | null;
  /** The lowest price, not the price of one home. */
  from?: true;
}

/** A home as an investment: a listing of ours or a unit in a developer's list. */
export interface Subject {
  /** project: a launch, where the price is where prices start. */
  kind: 'listing' | 'unit' | 'project';
  id: string;
  title: string;
  reference: string;
  areaSlug: string | null;
  areaName: string | null;
  type: string | null;
  bedrooms: number | null;
  sizeSqft: number | null;
  offPlan: boolean;
  price: Sourced;
  rent?: Sourced | null;
  areaPsf?: Sourced | null;
  /** AED per sq ft and year. */
  service?: Sourced | null;
  handover?: { text: string; source: string; asOf: string } | null;
  paymentPlan?: { text: string; source: string; asOf: string } | null;
  /** The first price we have for it, when that was another one. */
  firstPrice?: Sourced | null;
  /** Its page on the website. */
  path?: string | null;
}

const oldest = (...days: string[]) => days.reduce((a, b) => (b < a ? b : a));
const pct1 = (n: number) => Math.round(n * 10) / 10;

/** What each worked-out figure is made from, shown as its source. */
const FROM = {
  psf: 'Price divided by size',
  gross_yield: 'A year\'s rent divided by the price',
  service_year: 'Service charge times size',
  net_yield: 'Rent less the service charge, divided by the price',
} as const;

/** Every figure for one home, in a fixed order. What can't be worked out is there with no value. */
export function figuresOf(s: Subject): Figure[] {
  const price = s.price.value;
  const none = (key: FigureKey): Figure => ({ key, value: null, source: null, asOf: null });
  const given = (key: FigureKey, v: Sourced | null | undefined): Figure => (v ? { key, value: v.value, source: v.source, asOf: v.asOf } : none(key));
  const said = (key: FigureKey, v: { text: string; source: string; asOf: string } | null | undefined): Figure => (v ? { key, value: null, text: v.text, source: v.source, asOf: v.asOf } : none(key));
  const psf = s.sizeSqft ? Math.round(price / s.sizeSqft) : null;
  const gross = s.rent ? grossYield(s.rent.value, price) : null;
  const service = s.service && s.sizeSqft ? Math.round(s.service.value * s.sizeSqft) : null;
  const net = s.rent && service !== null && s.rent.value > service ? grossYield(s.rent.value - service, price) : null;
  const change = s.firstPrice ? pct1(((price - s.firstPrice.value) / s.firstPrice.value) * 100) : null;
  return [
    s.kind === 'project' ? { ...given('price', s.price), from: true as const } : given('price', s.price),
    psf === null ? none('psf') : { key: 'psf', value: psf, source: FROM.psf, asOf: s.price.asOf },
    given('area_psf', s.areaPsf),
    given('rent', s.rent),
    gross === null ? none('gross_yield') : { key: 'gross_yield', value: gross, source: FROM.gross_yield, asOf: oldest(s.price.asOf, s.rent!.asOf) },
    given('service_rate', s.service),
    service === null ? none('service_year') : { key: 'service_year', value: service, source: FROM.service_year, asOf: s.service!.asOf },
    net === null ? none('net_yield') : { key: 'net_yield', value: net, source: FROM.net_yield, asOf: oldest(s.price.asOf, s.rent!.asOf, s.service!.asOf) },
    change === null ? none('price_change') : { key: 'price_change', value: change, source: `First price: ${s.firstPrice!.source}`, asOf: s.price.asOf },
    said('handover', s.handover),
    said('payment_plan', s.paymentPlan),
  ];
}

export const figure = (list: Figure[], key: FigureKey) => list.find((f) => f.key === key);

export type FitCode = 'budget' | 'over' | 'under' | 'area' | 'other_area' | 'type' | 'beds' | 'stage' | 'yield' | 'yield_low' | 'yield_unknown';
/** Whether a home suits a profile, and why. An unknown yield doesn't rule it out, but it is said. */
export function fitsProfile(p: InvestorProfile, s: Subject): { fits: boolean; why: FitCode[]; but: FitCode[] } {
  const why: FitCode[] = [];
  const but: FitCode[] = [];
  const price = s.price.value;
  if (p.budgetMax && price > p.budgetMax) but.push('over');
  else if (p.budgetMin && price < p.budgetMin) but.push('under');
  else if (p.budgetMax || p.budgetMin) why.push('budget');
  if (p.areas.length) (s.areaSlug && p.areas.includes(s.areaSlug) ? why : but).push(s.areaSlug && p.areas.includes(s.areaSlug) ? 'area' : 'other_area');
  // A launch without unit types on its page can't be held against a type or a number of bedrooms.
  const open = s.kind === 'project';
  if (p.types.length && !(open && !s.type) && !(s.type && (p.types as string[]).includes(s.type))) but.push('type');
  if (open && s.bedrooms === null) void 0;
  else if ((p.minBeds ?? null) !== null && (s.bedrooms ?? -1) < p.minBeds!) but.push('beds');
  else if ((p.maxBeds ?? null) !== null && (s.bedrooms ?? 99) > p.maxBeds!) but.push('beds');
  if (p.stage !== 'any' && s.offPlan !== (p.stage === 'off_plan')) but.push('stage');
  const gross = figure(figuresOf(s), 'gross_yield')?.value ?? null;
  let unknown = false;
  if (p.targetYield) {
    if (gross === null) unknown = true;
    else (gross >= p.targetYield ? why : but).push(gross >= p.targetYield ? 'yield' : 'yield_low');
  }
  return { fits: !but.length, why, but: unknown ? [...but, 'yield_unknown'] : but };
}

// ─── Words ──────────────────────────────────────────────────────────────

const n0 = (n: number) => Math.round(n).toLocaleString('en-US');
const n2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString('en-US');
const AR_DAY = new Intl.DateTimeFormat('ar-AE-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayText = (day: string, lang: Lang) => (lang === 'ar' ? AR_DAY.format(new Date(`${day}T00:00:00Z`)) : formatDay(`${day}T12:00:00Z`));

type Words = {
  labels: Record<FigureKey, string>;
  none: string;
  fit: Record<FitCode, string>;
  source: (source: string, day: string) => string;
  disclaimer: string;
  optOut: string;
  hello: (name: string) => string;
};
const SOURCES_AR: Record<string, string> = {
  [FROM.psf]: 'السعر مقسومًا على المساحة', [FROM.gross_yield]: 'إيجار سنة مقسومًا على السعر', [FROM.service_year]: 'رسوم الخدمة مضروبة في المساحة', [FROM.net_yield]: 'الإيجار بعد خصم رسوم الخدمة مقسومًا على السعر',
};

export const INVESTOR_WORDS: Record<Lang, Words> = {
  en: {
    labels: { price: 'Price', psf: 'Price per sq ft', area_psf: 'Asking prices nearby, per sq ft', rent: 'Estimated rent a year', gross_yield: 'Estimated gross yield', service_rate: 'Service charge per sq ft a year', service_year: 'Service charge a year', net_yield: 'Estimated yield after the service charge', price_change: 'Price since we first had it', handover: 'Handover', payment_plan: 'Payment plan' },
    none: 'Not on record',
    fit: { budget: 'Within the budget', over: 'Over the budget', under: 'Under the lowest budget', area: 'In an area they want', other_area: 'Outside their areas', type: 'Another type of property', beds: 'Another number of bedrooms', stage: 'Not the stage they want', yield: 'Meets the target yield on our estimate', yield_low: 'Under the target yield on our estimate', yield_unknown: 'No rent on record, so the yield can\'t be estimated' },
    source: (s, d) => `${s}; ${d}`,
    disclaimer: 'This is information to help you decide, not financial advice. Rents and yields are estimates before other costs, and prices and availability can change.',
    optOut: 'To stop these alerts, reply to this email and say so.',
    hello: (n) => `Hi ${n},`,
  },
  ar: {
    labels: { price: 'السعر', psf: 'السعر لكل قدم مربع', area_psf: 'أسعار العرض القريبة لكل قدم مربع', rent: 'الإيجار السنوي التقديري', gross_yield: 'العائد الإجمالي التقديري', service_rate: 'رسوم الخدمة لكل قدم مربع سنويًا', service_year: 'رسوم الخدمة السنوية', net_yield: 'العائد التقديري بعد رسوم الخدمة', price_change: 'تغير السعر منذ أول سعر لدينا', handover: 'التسليم', payment_plan: 'خطة السداد' },
    none: 'غير متوفر لدينا',
    fit: { budget: 'ضمن الميزانية', over: 'أعلى من الميزانية', under: 'أقل من الحد الأدنى للميزانية', area: 'في منطقة مطلوبة', other_area: 'خارج المناطق المطلوبة', type: 'نوع عقار مختلف', beds: 'عدد غرف مختلف', stage: 'مرحلة مختلفة عن المطلوب', yield: 'يحقق العائد المستهدف حسب تقديرنا', yield_low: 'أقل من العائد المستهدف حسب تقديرنا', yield_unknown: 'لا يوجد إيجار مسجل لدينا، لذلك لا يمكن تقدير العائد' },
    source: (s, d) => `${SOURCES_AR[s] ?? s}؛ ${d}`,
    disclaimer: 'هذه معلومات تساعدك على اتخاذ القرار وليست نصيحة مالية. الإيجارات والعوائد تقديرية قبل أي تكاليف أخرى، وقد تتغير الأسعار والتوفر.',
    optOut: 'لإيقاف هذه التنبيهات، يرجى الرد على هذه الرسالة وطلب ذلك.',
    hello: (n) => `مرحبًا ${n}،`,
  },
};

/** A figure as it is shown: "AED 1,250,000", "6.4%", "Q4 2028". */
export function figureText(f: Figure, lang: Lang = 'en'): string {
  if (f.text) return f.text;
  if (f.value === null) return INVESTOR_WORDS[lang].none;
  if (f.key === 'gross_yield' || f.key === 'net_yield') return `${f.value.toFixed(1)}%`;
  if (f.key === 'price_change' && !f.value) return lang === 'ar' ? 'لم يتغير' : 'No change';
  if (f.key === 'price_change') return `${f.value > 0 ? '+' : ''}${f.value.toFixed(1)}%`;
  const v = f.key === 'service_rate' ? n2(f.value) : n0(f.value);
  if (f.from) return lang === 'ar' ? `من ${v} درهم` : `from AED ${v}`;
  return lang === 'ar' ? `${v} درهم` : `AED ${v}`;
}
export const figureSource = (f: Figure, lang: Lang = 'en') => (f.source && f.asOf ? INVESTOR_WORDS[lang].source(f.source, dayText(f.asOf, lang)) : null);

export interface ReportItem { kind: Subject['kind']; path?: string | null; id: string; title: string; reference: string; areaName: string | null; bedrooms: number | null; sizeSqft: number | null; figures: Figure[]; why: FitCode[]; but: FitCode[]; /** What an alert is about. */ news?: 'new' | 'price' | 'launch' }

/** The built-in explanation: which home has the higher estimate and what is missing. Only figures in the items. */
export function explainItems(items: ReportItem[], lang: Lang = 'en'): string {
  const ar = lang === 'ar';
  const by = (key: FigureKey, dir: 1 | -1) => items.map((i) => ({ i, v: figure(i.figures, key)?.value ?? null })).filter((x): x is { i: ReportItem; v: number } => x.v !== null).sort((a, b) => dir * (a.v - b.v));
  const out: string[] = [];
  const yields = by('gross_yield', -1);
  const psf = by('psf', 1);
  if (yields.length) out.push(ar ? `أعلى عائد إجمالي تقديري هنا هو ${yields[0].v.toFixed(1)}% في ${yields[0].i.title}.` : items.length > 1 ? `${yields[0].i.title} has the highest estimated gross yield here, at ${yields[0].v.toFixed(1)}%.` : `The estimated gross yield is ${yields[0].v.toFixed(1)}%.`);
  if (items.length > 1 && psf.length > 1) out.push(ar ? `أقل سعر لكل قدم مربع هو ${n0(psf[0].v)} درهم في ${psf[0].i.title}.` : `${psf[0].i.title} is the lowest per square foot, at AED ${n0(psf[0].v)}.`);
  const noRent = items.filter((i) => figure(i.figures, 'gross_yield')?.value === null).length;
  if (noRent) out.push(ar ? `لا يتوفر لدينا إيجار مقارن لـ ${noRent} من هذه العقارات، لذلك لا يظهر لها عائد تقديري.` : noRent === items.length ? 'We have no comparable rents on record, so no yield is estimated.' : `For ${noRent} of them we have no comparable rent on record, so no yield is estimated.`);
  const noService = items.filter((i) => figure(i.figures, 'service_rate')?.value === null).length;
  if (noService) out.push(ar ? 'رسوم الخدمة غير مسجلة لدينا لكل العقارات، فاسألنا عنها قبل اتخاذ القرار.' : noService === items.length ? 'Service charges aren\'t on record here, so ask us for them before you decide.' : 'Service charges aren\'t on record for all of them, so ask us before you decide.');
  return out.join(' ');
}

export interface ReportView { title: string; text: string; items: ReportItem[]; language: Lang; kind: 'report' | 'alert' }

/** The whole report as plain text, for an email. The closing lines are added here, so no draft can leave them out. */
export function reportText(r: ReportView, o: { name: string; from: string; link?: (i: ReportItem) => string | null }): string {
  const w = INVESTOR_WORDS[r.language];
  const items = r.items.map((i, k) => {
    const link = o.link?.(i);
    return [`${k + 1}. ${i.title} (${i.reference})`, ...(link ? [link] : []), ...i.figures.filter((f) => f.value !== null || f.text || ['rent', 'gross_yield', 'service_rate'].includes(f.key)).map((f) => `   ${w.labels[f.key]}: ${figureText(f, r.language)}${figureSource(f, r.language) ? ` (${figureSource(f, r.language)})` : ''}`)].join('\n');
  });
  return [w.hello(o.name), r.text, ...items, w.disclaimer, ...(r.kind === 'alert' ? [w.optOut] : []), o.from].filter(Boolean).join('\n\n');
}

/** Words that turn information into advice or a promise. A draft that holds one can't be sent. */
const ADVICE_EN = /\b(guarantee\w*|risk[- ]free|you should (?:buy|invest)|we (?:recommend|advise)|i (?:recommend|advise)|(?:great|good|best|excellent|safe|solid) (?:investment|buy|deal)|will (?:rise|double|increase|appreciate|go up)|sure to|can'?t lose|certain to|undervalued|bargain)\b/i;
const ADVICE_AR = /(مضمون|ننصح|أنصح|انصح|بدون مخاطر|سيرتفع|سترتفع|سيتضاعف|أفضل استثمار|افضل استثمار|فرصة لا تعوض)/;
export function adviceIn(text: string): string | null {
  return (ADVICE_EN.exec(text) ?? ADVICE_AR.exec(text))?.[0] ?? null;
}
