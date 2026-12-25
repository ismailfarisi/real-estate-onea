import { isPhone, LIMITS, type Needs, type PropertyType, type Purpose } from '@re/shared';
import type { Vocabulary } from '../ai/ai.types.js';

/**
 * Reads what someone wrote in English or Arabic into search terms, by rules. It runs the described
 * search and the built-in assistant when no AI model is connected, and it checks a model's numbers.
 */

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** Lower case, Western digits, and one spelling for Arabic letters people type in several ways. */
export function plain(text: string) {
  return text
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .replace(/[\u064b-\u0652\u0640\u200e\u200f]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whole words only; an Arabic word may carry و ف ب ل ك and ال in front. */
const has = (t: string, word: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:[وفبلك]{0,2}(?:ال|ل)?)?${esc(word.replace(/^ال/, ''))}(?![\\p{L}\\p{N}])`, 'u').test(t) || (/^[\x00-\x7f]+$/.test(word) && new RegExp(`(?<![a-z0-9])${esc(word)}(?![a-z0-9])`).test(t));
const any = (t: string, words: string[]) => words.some((w) => has(t, plain(w)));

const TYPES: Record<PropertyType, string[]> = {
  apartment: ['apartment', 'apartments', 'flat', 'flats', 'condo', 'شقة', 'شقق'],
  villa: ['villa', 'villas', 'فيلا', 'فلل', 'فيلات'],
  townhouse: ['townhouse', 'townhouses', 'town house', 'تاون هاوس', 'تاونهاوس'],
  penthouse: ['penthouse', 'penthouses', 'بنتهاوس'],
  duplex: ['duplex', 'duplexes', 'دوبلكس'],
  land: ['land', 'plot', 'plots', 'أرض', 'أراضي'],
  office: ['office', 'offices', 'مكتب', 'مكاتب'],
  retail: ['retail', 'shop', 'shops', 'محل', 'محلات'],
  warehouse: ['warehouse', 'warehouses', 'مستودع', 'مستودعات'],
};

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  واحده: 1, غرفه: 1, غرفتين: 2, غرفتان: 2, ثلاث: 3, اربع: 4, خمس: 5, ست: 6, سبع: 7,
};

export interface Money { value: number; from: number; to: number; marked: boolean }

const MULTIPLIER = '(million|mln|mil|mn|m|thousand|k|مليون|ملايين|الف|الاف)';
/** Every amount in a text: "1.5m", "AED 950,000", "150k", "مليون درهم". marked: it carried a currency or a "million". */
export function amounts(raw: string): Money[] {
  const t = plain(raw);
  const out: Money[] = [];
  const re = new RegExp(`(aed|dhs?|usd|\\$|€|£|درهم|دولار)?\\s*(?<![\\p{L}\\p{N}.,+])(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)\\s*(?:${MULTIPLIER}(?![\\p{L}\\p{N}]))?\\s*(aed|dhs?|usd|dirhams?|dollars?|درهما?|دولار)?`, 'gu');
  for (const m of t.matchAll(re)) {
    const n = Number(m[2].replace(/,/g, ''));
    const unit = m[3];
    const by = !unit ? 1 : /^(million|mln|mil|mn|m|مليون|ملايين)$/.test(unit) ? 1e6 : 1e3;
    out.push({ value: Math.round(n * by * 100) / 100, from: m.index, to: m.index + m[0].length, marked: !!(m[1] || m[4] || unit) });
  }
  // "a million", "two million", "مليون ونصف", with no digits.
  const words = /(?<![\p{L}\p{N}.])(?:(a|one|two|three|four|five|six|seven|half a)\s+)?(million|مليونين|مليون ونصف|مليون)(?![\p{L}\p{N}])/gu;
  for (const m of t.matchAll(words)) {
    if (/\d\s*$/.test(t.slice(0, m.index))) continue;
    const k = m[1] === 'half a' ? 0.5 : (NUMBER_WORDS[m[1] ?? ''] ?? 1);
    out.push({ value: (m[2] === 'مليونين' ? 2 : m[2] === 'مليون ونصف' ? 1.5 : k) * 1e6, from: m.index, to: m.index + m[0].length, marked: true });
  }
  return out.sort((a, b) => a.from - b.from);
}

const UP_TO = /(under|below|up to|less than|no more than|not more than|max(?:imum)?|within|at most|budget(?: is| of| around| about)?|اقل من|حتي|لا يتجاوز|لا تتجاوز|بحدود|حدود|ميزانيتي|ميزانيه|بميزانيه)\W*(?:of|is|about|around|هي)?\W*(?:aed|dhs?)?\s*$/;
const AT_LEAST = /(over|above|at least|more than|min(?:imum)?|from|starting at|اكثر من|علي الاقل|ابتداء من|من)\W*(?:aed|dhs?)?\s*$/;

export interface Understood {
  needs: Needs;
  contact: { name?: string; phone?: string; email?: string };
  human: boolean;
  /** Asks what a home would earn or cost to run. */
  figures: boolean;
  viewing: boolean;
  cancel: boolean;
  move: boolean;
  stop: boolean;
  greeting: boolean;
  /** Asks whether they are talking to a person or a machine. */
  who: boolean;
  /** Asks about one of the homes already shown: "the second one". 1 is the first. */
  ordinal?: number;
  reference?: string;
}

export function understand(raw: string, vocab: Vocabulary): Understood {
  const t = plain(raw);
  const needs: Needs = {};

  // ── who they are ──
  const contact: Understood['contact'] = {};
  const email = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i.exec(raw)?.[0];
  if (email && email.length <= LIMITS.email) contact.email = email.toLowerCase();
  // A listing's reference has a run of digits too, so it is taken out first.
  const phone = /(?<![\p{L}\d-])(?:\+|00)?\d(?:[\s().-]?\d){7,14}/u.exec(t.replace(REFERENCE, ' '))?.[0];
  if (phone && isPhone(phone) && (/^(\+|00|0?5)/.test(phone) || phone.replace(/\D/g, '').length >= 9)) contact.phone = phone.trim();
  const name = /(?:my name is|my name's|i am|i'm|this is|name:|اسمي|انا اسمي|الاسم)\s*[:،]?\s*([\p{L}][\p{L}'’-]*(?:\s+(?!and\b|my\b|on\b|at\b|from\b|looking\b|interested\b|phone\b|email\b|ورقمي|رقمي|وبريدي)[\p{L}][\p{L}'’-]*){0,3})/iu.exec(raw)?.[1]?.trim();
  if (name && name.length >= 2 && name.length <= 80 && !NOT_NAMES.has(plain(name.split(/\s+/)[0]))) contact.name = name;
  // What is left once the phone and email are out, so a phone number is never read as a budget.
  let rest = t;
  if (contact.phone) rest = rest.replace(phone!, ' ');
  if (email) rest = rest.replace(email.toLowerCase(), ' ');

  // ── what they want ──
  const purpose: Purpose | undefined = any(rest, ['off plan', 'off-plan', 'offplan', 'under construction', 'new launch', 'على الخارطة', 'قيد الإنشاء']) ? 'off_plan'
    : any(rest, ['rent', 'rental', 'renting', 'lease', 'to let', 'per year', 'a year', 'per month', 'a month', 'إيجار', 'للايجار', 'استئجار', 'سنويا', 'شهريا']) ? 'rent'
    : any(rest, ['buy', 'buying', 'purchase', 'for sale', 'invest', 'investment', 'own', 'شراء', 'للبيع', 'أشتري', 'تملك', 'استثمار']) ? 'sale' : undefined;
  if (purpose) needs.purpose = purpose;
  if (any(rest, ['invest', 'investment', 'investor', 'roi', 'yield', 'استثمار', 'مستثمر', 'عائد'])) needs.use = 'invest';
  else if (any(rest, ['live in', 'to live', 'for my family', 'our family', 'move in', 'للسكن', 'أسكن', 'لعائلتي'])) needs.use = 'live';

  const types = (Object.keys(TYPES) as PropertyType[]).filter((k) => any(rest, TYPES[k]));
  if (types.length) needs.types = types;

  // Longest names first, so "Dubai Marina" isn't also read as another area called "Marina".
  let left = rest;
  const areas: string[] = [];
  for (const { slug, name: n } of vocab.areas.flatMap((a) => [...a.names, ...shortNames(a.names, vocab)].map((x) => ({ slug: a.slug, name: plain(x) }))).sort((a, b) => b.name.length - a.name.length)) {
    if (n.length >= 3 && has(left, n)) {
      if (!areas.includes(slug)) areas.push(slug);
      left = left.replace(n, ' ');
    }
  }
  if (areas.length) needs.areas = areas;

  // Bedrooms: "2 bed", "2-3 bedrooms", "3+ beds", "studio", "غرفتين".
  const bedWord = '(?:bed(?:room)?s?|br|bhk|b\\/r|غرف(?:ه)?(?: نوم)?|غرفه نوم)';
  const range = new RegExp(`(\\d)\\s*(?:-|to|or|–|الي|او)\\s*(\\d)\\s*-?${bedWord}`, 'u').exec(rest);
  const one = new RegExp(`(\\d)\\s*(\\+|or more)?\\s*-?\\s*${bedWord}`, 'u').exec(rest);
  const word = new RegExp(`(one|two|three|four|five|six|seven|ثلاث|اربع|خمس|ست|سبع)\\s*-?\\s*${bedWord}`, 'u').exec(rest);
  if (any(rest, ['studio', 'استوديو'])) { needs.minBeds = 0; needs.maxBeds = 0; }
  if (range) { needs.minBeds = Math.min(+range[1], +range[2]); needs.maxBeds = Math.max(+range[1], +range[2]); }
  else if (one) { needs.minBeds = +one[1]; if (!one[2] && !/(at least|minimum|علي الاقل)\s*$/.test(rest.slice(0, one.index))) needs.maxBeds = +one[1]; }
  else if (word) { needs.minBeds = needs.maxBeds = NUMBER_WORDS[word[1]]; }
  else if (/غرفت(?:ين|ان|ا|ي)/.test(rest)) { needs.minBeds = needs.maxBeds = 2; }
  else if (/غرفه(?: نوم)? واحده/.test(rest)) { needs.minBeds = needs.maxBeds = 1; }

  // Budget. Sizes, bedrooms and years are not money.
  const monthly = any(rest, ['per month', 'a month', 'monthly', '/month', 'شهريا', 'في الشهر']);
  const money = amounts(rest).filter((m) => (m.marked || m.value >= (monthly ? 1000 : 10_000)) && m.value >= 500 && !/^\s*(sq|sqft|square|قدم|metre|meter|m2|bed|br)/.test(rest.slice(m.to)));
  if (money.length >= 2 && /^\s*(?:aed|dhs?)?\s*(?:-|to|and|–|الي|و)\s*(?:aed|dhs?)?\s*$/.test(rest.slice(money[0].to, money[1].from))) {
    // "1 to 2 million": the first takes the second's unit.
    const [a, b] = money;
    needs.budgetMin = Math.min(a.value, b.value);
    needs.budgetMax = Math.max(a.value, b.value);
  } else if (money.length) {
    const small = /(\d+(?:\.\d+)?)\s*(?:-|to|–|الي)\s*(?=\d+(?:\.\d+)?\s*(?:million|m|mn|مليون|k|الف))/.exec(rest);
    const m = money[0];
    const before = rest.slice(0, m.from);
    if (small && m.value >= 1000 && +small[1] < 1000) {
      const unit = m.value >= 1e6 ? 1e6 : 1e3;
      needs.budgetMin = +small[1] * unit;
      needs.budgetMax = m.value;
    } else if (AT_LEAST.test(before) && !UP_TO.test(before)) needs.budgetMin = m.value;
    else needs.budgetMax = m.value;
  }
  if (monthly && (needs.purpose ?? 'rent') === 'rent') {
    if (needs.budgetMin) needs.budgetMin *= 12;
    if (needs.budgetMax) needs.budgetMax *= 12;
  }

  if (any(rest, ['asap', 'immediately', 'right away', 'this month', 'now', 'urgent', 'فورا', 'حالا', 'الآن', 'هذا الشهر', 'مستعجل'])) needs.timing = 'now';
  else if (/(?:next|within|in|خلال)\s*(?:the next\s*)?(?:1|2|3|one|two|three|couple of|few)?\s*(?:months?|weeks?)|next month|الشهر القادم|شهرين|3 اشهر|ثلاثه اشهر/.test(rest)) needs.timing = '3_months';
  else if (/(?:4|5|6|four|five|six)\s*months?|6 اشهر|سته اشهر|نصف سنه/.test(rest)) needs.timing = '6_months';
  else if (any(rest, ['just looking', 'just browsing', 'exploring', 'no rush', 'أستكشف', 'فقط أتصفح', 'لست مستعجلا'])) needs.timing = 'exploring';

  if (any(rest, ['cash', 'cash buyer', 'نقدا', 'كاش', 'نقدي'])) needs.finance = 'cash';
  else if (any(rest, ['pre-approved', 'preapproved', 'pre approved', 'pre-approval', 'موافقة مبدئية'])) needs.finance = 'mortgage_approved';
  else if (any(rest, ['mortgage', 'loan', 'finance', 'bank', 'رهن', 'تمويل', 'قرض'])) needs.finance = 'mortgage';

  const ready = /(?:ready|hand(?:ed)? ?over|complet(?:e|ed|es|ion)|deliver(?:ed|y)|finished|تسليم\S*|التسليم|يسلم|جاهز\S*)(?:[^.\d]|q[1-4]){0,20}(20[2-4]\d)(?!\d)|(20[2-4]\d)\s*(?:hand ?over|completion|delivery)/.exec(rest);
  if (ready) needs.readyBy = +(ready[1] ?? ready[2]);

  const must = vocab.amenities.filter((a) => a.length >= 3 && (has(rest, plain(a)) || amenityWords(a).some((w) => has(rest, w))));
  if (must.length) needs.mustHave = must.slice(0, 8);

  // ── what they want done ──
  const ordinal = /(?:^|[^\p{L}])(first|1st|second|2nd|third|3rd|fourth|4th|الاول|الاولي|الثاني|الثانيه|الثالث|الثالثه)(?:$|[^\p{L}])/u.exec(t)?.[1];
  const ORD: Record<string, number> = { first: 1, '1st': 1, الاول: 1, الاولي: 1, second: 2, '2nd': 2, الثاني: 2, الثانيه: 2, third: 3, '3rd': 3, الثالث: 3, الثالثه: 3, fourth: 4, '4th': 4 };
  const reference = REFERENCE.exec(raw)?.[0]?.toUpperCase();
  return {
    needs, contact,
    figures: /(yield|\broi\b|return on|rental (?:income|return)|how much (?:rent|would it rent)|service charge|رسوم الخدم|العايد|عايد|العائد|عائد)/.test(t),
    human: any(t, ['human', 'an agent', 'your agent', 'the agent', 'advisor', 'adviser', 'real person', 'someone call', 'call me', 'speak to', 'talk to', 'a person', 'مستشار', 'شخص حقيقي', 'موظف', 'اتصلوا بي', 'أتحدث مع', 'اتصل بي', 'وسيط']),
    viewing: any(t, ['viewing', 'visit', 'see it', 'view it', 'i view', 'to view', 'view the first', 'view the second', 'view this', 'view that', 'see the', 'see one', 'to see', 'i see', 'tour', 'book', 'appointment', 'show me around', 'معاينة', 'زيارة', 'أزور', 'موعد', 'أشوف', 'حجز']),
    cancel: any(t, ['cancel', 'إلغاء', 'ألغي', 'الغ']),
    move: any(t, ['reschedule', 'move it', 'another time', 'different time', 'change the time', 'postpone', 'تأجيل', 'تغيير الموعد', 'وقت آخر']),
    stop: asksToStop(t),
    who: /(are you|is this|am i (?:talking|speaking|chatting) (?:to|with)) (?:an? )?(?:real |actual )?(human|person|bot|robot|ai|machine|computer|automated)|هل انت (?:انسان|روبوت|شخص|بشر|الي)/.test(t),
    greeting: /^(hi|hello|hey|good (morning|afternoon|evening)|salam|assalam.*|السلام عليكم|مرحبا|اهلا|صباح الخير|مساء الخير)[\s!.,،]*$/u.test(t),
    ordinal: ordinal ? ORD[ordinal] : undefined,
    reference,
  };
}

/** A listing's reference, like LH-S-2026-00012. */
const REFERENCE = /(?<![a-z0-9])[a-z]{2,8}(?:-[a-z]{1,3})?(?:-\d{2,6}){1,3}(?![a-z0-9])/i;

const NOT_NAMES = new Set(['looking', 'interested', 'searching', 'a', 'an', 'the', 'not', 'in', 'from', 'moving', 'after', 'here', 'about', 'just', 'planning', 'ready', 'happy', 'sure', 'trying', 'buying', 'renting', 'ابحث', 'اريد', 'مهتم']);

/** "Dubai Marina" is also just "Marina", unless another area has that word too. */
function shortNames(names: string[], vocab: Vocabulary): string[] {
  const drop = /^(dubai|دبي|the)\s+|\s+(dubai|دبي)$/i;
  return names.flatMap((n) => {
    const short = n.replace(drop, '').trim();
    if (short === n || short.length < 4) return [];
    return vocab.areas.filter((a) => a.names.some((x) => has(plain(x), plain(short)))).length === 1 ? [short] : [];
  });
}

/** Other words people use for an amenity the listings name in full. */
function amenityWords(name: string): string[] {
  const n = plain(name);
  const out: string[] = [];
  const add = (re: RegExp, ...w: string[]) => { if (re.test(n)) out.push(...w.map(plain)); };
  add(/pool/, 'pool', 'swimming', 'مسبح', 'حمام سباحة');
  add(/gym/, 'gym', 'fitness', 'نادي رياضي', 'جيم');
  add(/balcon/, 'balcony', 'بلكونة', 'شرفة');
  add(/parking/, 'parking', 'موقف', 'مواقف');
  add(/sea view/, 'sea view', 'إطلالة بحرية');
  add(/marina view/, 'marina view', 'إطلالة على المارينا');
  add(/garden/, 'garden', 'حديقة');
  add(/maid/, "maid's room", 'maids room', 'maid room', 'غرفة خادمة');
  add(/pet/, 'pets', 'pet friendly', 'حيوانات أليفة');
  return out;
}

/** Puts new answers over old ones. A new purpose starts the budget again, since rents and prices differ. */
export function mergeNeeds(old: Needs, next: Needs): Needs {
  const out: Needs = { ...old };
  if (next.purpose && old.purpose && (next.purpose === 'rent') !== (old.purpose === 'rent')) { delete out.budgetMin; delete out.budgetMax; }
  for (const [k, v] of Object.entries(next)) if (v !== undefined && !(Array.isArray(v) && !v.length)) (out as Record<string, unknown>)[k] = v;
  if (next.minBeds !== undefined && next.maxBeds === undefined) delete out.maxBeds;
  if (out.budgetMin && out.budgetMax && out.budgetMin > out.budgetMax) {
    if (next.budgetMax !== undefined) delete out.budgetMin;
    else delete out.budgetMax;
  }
  return out;
}

/** What is still missing before homes can be matched well, most useful first. */
export function missing(n: Needs): ('purpose' | 'area' | 'budget' | 'beds' | 'timing' | 'finance')[] {
  const out: ReturnType<typeof missing> = [];
  if (!n.purpose) out.push('purpose');
  if (!n.areas?.length) out.push('area');
  if (!n.budgetMax && !n.budgetMin) out.push('budget');
  if (n.minBeds === undefined && !(n.types ?? []).some((t) => ['land', 'office', 'retail', 'warehouse'].includes(t))) out.push('beds');
  if (!n.timing) out.push('timing');
  if (!n.finance && n.purpose && n.purpose !== 'rent') out.push('finance');
  return out;
}

/** They want no more messages or calls. Code acts on this by itself, so it never hangs on what a model does. */
export function asksToStop(text: string): boolean {
  const t = plain(text);
  return /^(please )?(stop|unsubscribe|توقف|الغاء الاشتراك|ايقاف)[.!]?$/.test(t)
    || any(t, ['stop messaging', 'stop calling', 'stop contacting', "don't message", 'do not message', "don't call me again", 'do not call me again', "don't contact me", 'do not contact me', 'never call me', 'no more messages', 'no more calls', 'remove me from', 'take me off', 'remove my number', 'لا تراسلوني', 'لا تتصلوا بي', 'لا تتصل بي', 'احذفوا رقمي']);
}

/** The contact details in a message. A bare name counts too: "Sara Khan, 050 123 4567". */
export function contactIn(text: string, vocab: Vocabulary, known?: string): { name?: string; phone?: string; email?: string } {
  const contact = { ...understand(text, vocab).contact };
  if (!contact.name && (contact.phone || contact.email) && !known) {
    const guess = text.replace(contact.phone ?? ' ', ' ').replace(new RegExp((contact.email ?? '\u0000').replace(/[.+]/g, '\\$&'), 'i'), ' ').replace(/[^\p{L}\s'’-]/gu, ' ').trim().replace(/\s+/g, ' ');
    if (/^\p{L}[\p{L}'’-]+(?: \p{L}[\p{L}'’-]*){0,3}$/u.test(guess)) contact.name = guess;
  }
  return contact;
}
