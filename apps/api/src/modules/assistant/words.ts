import { DEFAULT_SETTINGS, type FitReason, type Lang, type Needs, type PropertyType } from '@re/shared';

/**
 * Everything the assistant says by itself, in English and Arabic: the built-in assistant's sentences,
 * reminders, and the reasons on a home. THE ARABIC WAS WRITTEN BY SOFTWARE and needs an Arabic
 * speaker's read, like the website's own Arabic.
 */

const n0 = (n: number) => Math.round(n).toLocaleString('en-US');
const DAY = { en: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }), ar: new Intl.DateTimeFormat('ar-AE-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }) };
export const dayLabel = (at: Date, lang: Lang) => DAY[lang].format(at);
export const aed = (n: number, lang: Lang) => (lang === 'ar' ? `${n0(n)} درهم` : `AED ${n0(n)}`);

/** "Mon 28 Dec, 4:00 PM" in Dubai time. Also what a visitor's button says, so it is read back exactly. */
export function timeLabel(at: Date, lang: Lang) {
  const o = { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true } as const;
  const p = Object.fromEntries(new Intl.DateTimeFormat(lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-US', o).formatToParts(at).map((x) => [x.type, x.value]));
  const time = `${p.hour}:${p.minute} ${p.dayPeriod}`;
  return lang === 'ar' ? `${p.weekday} ${p.day} ${p.month}، ${time}` : `${p.weekday} ${p.day} ${p.month}, ${time}`;
}

const TYPE: Record<PropertyType, [string, string, string]> = {
  apartment: ['apartment', 'apartments', 'شقة'], villa: ['villa', 'villas', 'فيلا'], townhouse: ['townhouse', 'townhouses', 'تاون هاوس'], penthouse: ['penthouse', 'penthouses', 'بنتهاوس'],
  duplex: ['duplex', 'duplexes', 'دوبلكس'], land: ['plot', 'plots', 'أرض'], office: ['office', 'offices', 'مكتب'], retail: ['shop', 'shops', 'محل تجاري'], warehouse: ['warehouse', 'warehouses', 'مستودع'],
};
const bedsText = (n: number | null, lang: Lang) =>
  n === null ? (lang === 'ar' ? 'عدد الغرف غير مذكور' : 'bedrooms not listed')
  : lang === 'ar' ? (n === 0 ? 'استوديو' : n === 1 ? 'غرفة نوم واحدة' : n === 2 ? 'غرفتا نوم' : n <= 10 ? `${n} غرف نوم` : `${n} غرفة نوم`)
  : n === 0 ? 'studio' : `${n} bedroom${n === 1 ? '' : 's'}`;

/** One reason, as a visitor reads it on the home's card. */
export function reasonText(r: FitReason, lang: Lang): string {
  const ar = lang === 'ar';
  const list = (a: string[]) => a.join(ar ? '، ' : ', ');
  switch (r.code) {
    case 'area': return ar ? `في ${r.area}` : `In ${r.area}`;
    case 'beds': return ar ? bedsText(r.beds, lang) : bedsText(r.beds, lang).replace(/^s/, 'S');
    case 'type': return r.type;
    case 'in_budget': return r.under >= 1000 ? (ar ? `أقل من ميزانيتك بـ ${aed(r.under, lang)}` : `${aed(r.under, lang)} under your budget`) : ar ? 'ضمن ميزانيتك' : 'Within your budget';
    case 'amenities': return ar ? `يتوفر: ${list(r.amenities)}` : `Has ${list(r.amenities)}`;
    case 'ready': return ar ? 'جاهز للسكن' : 'Ready to move into';
    case 'handover': return ar ? `التسليم ${r.handover}` : `Handover ${r.handover}`;
    case 'later_handover': return ar ? `التسليم ${r.handover}، بعد الموعد الذي طلبته` : `Handover ${r.handover}, later than you asked for`;
    case 'no_handover': return ar ? 'موعد التسليم غير مذكور في الإعلان' : 'The listing gives no handover date';
    case 'over_budget': return ar ? `أعلى من ميزانيتك بـ ${aed(r.over, lang)}` : `${aed(r.over, lang)} over your budget`;
    case 'other_area': return r.area ? (ar ? `في ${r.area}، منطقة أخرى` : `In ${r.area}, a different area`) : ar ? 'في منطقة أخرى' : 'In a different area';
    case 'other_beds': return r.beds === null ? bedsText(null, lang) : ar ? `${bedsText(r.beds, lang)}، خلاف ما طلبت` : `${bedsText(r.beds, lang)}, not what you asked for`.replace(/^s/, 'S');
    case 'missing_amenities': return ar ? `غير مذكور في الإعلان: ${list(r.amenities)}` : `Not listed: ${list(r.amenities)}`;
  }
}

/** "2 bedroom apartments in Dubai Marina up to AED 2,000,000", to say back what was understood. */
/** The same wishes with buy or rent filled in from the budget, for saying back. */
export const withAssumed = (n: Needs, assumed: 'buy' | 'rent' | null): Needs => (assumed ? { ...n, purpose: assumed === 'rent' ? 'rent' : 'sale' } : n);

export function needsText(n: Needs, lang: Lang, areaNames: Map<string, string>): string {
  const ar = lang === 'ar';
  const beds = n.minBeds === undefined && n.maxBeds === undefined ? '' : n.maxBeds === 0 ? (ar ? 'استوديو' : 'studio') : n.minBeds !== undefined && n.maxBeds !== undefined && n.minBeds !== n.maxBeds ? (ar ? `${n.minBeds} إلى ${n.maxBeds} غرف نوم` : `${n.minBeds} to ${n.maxBeds} bedroom`) : n.maxBeds === undefined ? (ar ? `${bedsText(n.minBeds!, lang)} أو أكثر` : `${n.minBeds}+ bedroom`) : ar ? bedsText(n.maxBeds, lang) : `${n.maxBeds} bedroom`;
  const types = n.types?.length ? n.types.map((t) => (ar ? TYPE[t][2] : TYPE[t][1])).join(ar ? ' أو ' : ' or ') : ar ? 'عقارات' : 'homes';
  const areas = n.areas?.map((a) => areaNames.get(a) ?? a).join(ar ? ' أو ' : ' or ');
  const what = n.purpose === 'rent' ? (ar ? 'للإيجار' : 'to rent') : n.purpose === 'off_plan' ? (ar ? 'على الخارطة' : 'off-plan') : n.purpose === 'sale' ? (ar ? 'للبيع' : 'for sale') : '';
  const year = n.purpose === 'rent' ? (ar ? ' سنويًا' : ' a year') : '';
  const money = n.budgetMin && n.budgetMax ? (ar ? `من ${aed(n.budgetMin, lang)} إلى ${aed(n.budgetMax, lang)}${year}` : `from ${aed(n.budgetMin, lang)} to ${aed(n.budgetMax, lang)}${year}`) : n.budgetMax ? (ar ? `حتى ${aed(n.budgetMax, lang)}${year}` : `up to ${aed(n.budgetMax, lang)}${year}`) : n.budgetMin ? (ar ? `من ${aed(n.budgetMin, lang)}${year}` : `from ${aed(n.budgetMin, lang)}${year}`) : '';
  const must = n.mustHave?.length ? (ar ? `مع ${n.mustHave.join('، ')}` : `with ${n.mustHave.join(', ')}`) : '';
  const ready = n.readyBy ? (ar ? `بتسليم حتى ${n.readyBy}` : `ready by ${n.readyBy}`) : '';
  return (ar ? [types, beds, what, areas && `في ${areas}`, money, ready, must] : [beds, types, what, areas && `in ${areas}`, money, ready, must]).filter(Boolean).join(' ');
}

const EN = {
  identity: (name: string, brokerage: string) => `Hi, I'm ${name}, an automated assistant for ${brokerage}. I can search the homes on our site, answer questions about them and set up viewings.`,
  askPurpose: 'Are you looking to buy, rent or invest off-plan?',
  askArea: 'Which area would you like to be in?',
  askBudget: 'What budget do you have in mind?',
  askBudgetRent: 'What is your budget for the year?',
  askBeds: 'How many bedrooms do you need?',
  askTiming: 'When would you like to move or complete?',
  askFinance: 'Will you pay cash or use a mortgage?',
  found: (what: string) => `Here is what we have for ${what}.`,
  foundNear: (what: string) => `Nothing on our site matches ${what} exactly. These come closest, and each one says what is different.`,
  foundNone: (what: string) => `We have nothing like that on the site at the moment: ${what}. I can ask an advisor to look further for you.`,
  project: (title: string, developer: string | undefined, from: string | null, handover: string | undefined) => `${title}${developer ? ` by ${developer}` : ''}${from ? `: prices start at ${from}` : ' is off-plan'}${handover ? `, with handover in ${handover}` : ''}. An advisor can tell you which homes are for sale now.`,
  projectUnits: (title: string, developer: string | undefined, n: number, from: string, handover: string | undefined, day: string) => `${title}${developer ? ` by ${developer}` : ''} has ${n === 1 ? '1 home' : `${n} homes`} for sale that ${n === 1 ? 'fits' : 'fit'}, from ${from}${handover ? `, with handover in ${handover}` : ''}. That is from the developer's price list of ${day}.`,
  noFigures: 'I have no investment figures for that home. An advisor can help with that.',
  viewHint: 'If you\'d like to see one, tell me which.',
  askContact: 'Please leave your name and a phone number or email, so the advisor can confirm with you.',
  askContactForHuman: (who: string | null) => `${who ? `${who} can` : 'One of our advisors can'} take this from here. Please leave your name and a phone number or email so they can reach you.`,
  times: (home: string) => `These times are free for ${home}. Which one suits you?`,
  whichTime: 'Which of these times suits you?',
  noTimes: 'I can\'t see a free time in the next two weeks, so I\'ve asked an advisor to arrange one with you.',
  whichHome: 'Which home would you like to see? Tell me its number or reference.',
  requested: (home: string, at: string, who: string) => `I've asked ${who} to show you ${home} on ${at}. They'll confirm the time with you.`,
  confirmed: (home: string, at: string, who: string) => `You're booked to see ${home} on ${at} with ${who}.`,
  moved: (home: string, at: string, confirmed: boolean) => (confirmed ? `Your viewing of ${home} is now on ${at}.` : `I've asked to move your viewing of ${home} to ${at}. The advisor will confirm it.`),
  cancelled: (home: string) => `Your viewing of ${home} is cancelled.`,
  noViewing: 'I can\'t find a viewing booked in this chat.',
  slotGone: 'That time has just been taken. Here are the times that are still free.',
  handover: (who: string | null) => `${who ?? 'One of our advisors'} will take it from here and get back to you.`,
  thanks: 'Thank you, I\'ve noted that.',
  homeFacts: 'Here is what the listing says.',
  notKnown: 'The listing doesn\'t say, so I\'d rather ask the advisor than guess.',
  stop: 'Understood. I won\'t message you again. You can write here any time.',
  checking: 'Thank you. One of our advisors is checking the reply and it will appear here.',
  followUp: (what: string) => `Hello again. Are you still looking for ${what}? I can show you what is on our site today, or an advisor can call you. Reply "stop" and I won't message again.`,
  reminder: (home: string, at: string, who: string) => `A reminder: your viewing of ${home} is on ${at} with ${who}. Reply here if you need to move or cancel it.`,
  whatNext: 'Tell me what you are looking for, such as "2 bedrooms in Dubai Marina under 2 million", or ask for an advisor.',
  iAm: (name: string) => `I'm ${name}, an automated assistant, not a person. I can pass you to one of our advisors whenever you like.`,
  spoken: (n: number, title: string, price: string) => `${n === 1 ? 'First' : n === 2 ? 'Second' : 'Third'}, ${title}, ${price}.`,
  onRequest: 'price on request',
  limit: 'You\'ve asked quite a lot already, so one of our advisors will carry on from here.',
};
type Phrases = { [K in keyof typeof EN]: (typeof EN)[K] extends (...a: infer A) => string ? (...a: A) => string : string };

const AR: Phrases = {
  identity: (name, brokerage) => `مرحبًا، أنا ${name}، مساعد آلي لدى ${brokerage}. يمكنني البحث في العقارات المعروضة على موقعنا والإجابة عن أسئلتك بشأنها وترتيب مواعيد المعاينة.`,
  askPurpose: 'هل ترغب في الشراء أم الإيجار أم الاستثمار على الخارطة؟',
  askArea: 'في أي منطقة تفضّل أن يكون العقار؟',
  askBudget: 'ما الميزانية التي تفكر فيها؟',
  askBudgetRent: 'ما ميزانيتك للسنة؟',
  askBeds: 'كم غرفة نوم تحتاج؟',
  askTiming: 'متى ترغب في الانتقال أو إتمام الشراء؟',
  askFinance: 'هل ستدفع نقدًا أم عن طريق تمويل عقاري؟',
  found: (what) => `إليك ما لدينا: ${what}.`,
  foundNear: (what) => `لا يوجد على موقعنا ما يطابق طلبك تمامًا (${what}). هذه أقرب الخيارات، ومع كل منها ما يختلف عن طلبك.`,
  foundNone: (what) => `لا يوجد على الموقع حاليًا ما يشبه ذلك: ${what}. يمكنني أن أطلب من أحد مستشارينا أن يبحث لك أكثر.`,
  project: (title, developer, from, handover) => `${title}${developer ? ` من ${developer}` : ''}${from ? `: تبدأ الأسعار من ${from}` : ' مشروع على الخارطة'}${handover ? `، والتسليم في ${handover}` : ''}. يمكن لأحد مستشارينا أن يخبرك بالوحدات المعروضة للبيع الآن.`,
  projectUnits: (title, developer, n, from, handover, day) => `في ${title}${developer ? ` من ${developer}` : ''} وحدات معروضة للبيع تناسب طلبك، وعددها ${n}، وتبدأ من ${from}${handover ? `، والتسليم في ${handover}` : ''}. هذا من قائمة أسعار المطور بتاريخ ${day}.`,
  noFigures: 'لا تتوفر لدي أرقام استثمارية لهذا العقار. يمكن لأحد مستشارينا مساعدتك في ذلك.',
  viewHint: 'إذا رغبت في معاينة أحدها فأخبرني أيها.',
  askContact: 'يرجى ترك اسمك ورقم هاتفك أو بريدك الإلكتروني حتى يؤكد المستشار الموعد معك.',
  askContactForHuman: (who) => `${who ? `سيتابع معك ${who}` : 'سيتابع معك أحد مستشارينا'}. يرجى ترك اسمك ورقم هاتفك أو بريدك الإلكتروني للتواصل معك.`,
  times: (home) => `هذه المواعيد متاحة لمعاينة ${home}. أيها يناسبك؟`,
  whichTime: 'أي هذه المواعيد يناسبك؟',
  noTimes: 'لا أرى موعدًا متاحًا خلال الأسبوعين القادمين، وقد طلبت من أحد مستشارينا أن يرتب موعدًا معك.',
  whichHome: 'أي عقار ترغب في معاينته؟ اذكر رقمه أو رمزه المرجعي.',
  requested: (home, at, who) => `طلبت من ${who} أن يعرض عليك ${home} يوم ${at}، وسيتم تأكيد الموعد معك.`,
  confirmed: (home, at, who) => `تم حجز معاينة ${home} يوم ${at} مع ${who}.`,
  moved: (home, at, confirmed) => (confirmed ? `أصبح موعد معاينة ${home} يوم ${at}.` : `طلبت نقل موعد معاينة ${home} إلى ${at}، وسيؤكده المستشار.`),
  cancelled: (home) => `تم إلغاء معاينة ${home}.`,
  noViewing: 'لا أجد موعد معاينة محجوزًا في هذه المحادثة.',
  slotGone: 'تم حجز هذا الموعد للتو. هذه المواعيد التي ما زالت متاحة.',
  handover: (who) => `${who ? `سيتابع معك ${who}` : 'سيتابع معك أحد مستشارينا'} وسيتم التواصل معك.`,
  thanks: 'شكرًا، سجّلت ذلك.',
  homeFacts: 'هذا ما يذكره الإعلان.',
  notKnown: 'لا يذكر الإعلان ذلك، وأفضّل أن أسأل المستشار بدلًا من التخمين.',
  stop: 'حسنًا، لن أراسلك مرة أخرى. يمكنك الكتابة هنا في أي وقت.',
  checking: 'شكرًا لك. يراجع أحد مستشارينا الرد وسيظهر هنا.',
  followUp: (what) => `مرحبًا مجددًا. هل ما زلت تبحث عن ${what}؟ يمكنني أن أعرض عليك ما على موقعنا اليوم، أو أن يتصل بك أحد مستشارينا. أرسل "توقف" ولن أراسلك مرة أخرى.`,
  reminder: (home, at, who) => `تذكير: موعد معاينة ${home} يوم ${at} مع ${who}. اكتب هنا إذا أردت تغييره أو إلغاءه.`,
  whatNext: 'أخبرني بما تبحث عنه، مثل "غرفتا نوم في دبي مارينا بأقل من 2 مليون"، أو اطلب التحدث مع مستشار.',
  iAm: (name) => `أنا ${name}، مساعد آلي ولست شخصًا. يمكنني تحويلك إلى أحد مستشارينا متى شئت.`,
  spoken: (n, title, price) => `${n === 1 ? 'أولًا' : n === 2 ? 'ثانيًا' : 'ثالثًا'}، ${title}، ${price}.`,
  onRequest: 'السعر عند الطلب',
  limit: 'لقد سألت كثيرًا، لذلك سيتابع معك أحد مستشارينا من هنا.',
};

/** The assistant's name, with the ready-made one put into the reader's language. */
export const nameIn = (name: string, lang: Lang) => (lang === 'ar' && name === DEFAULT_SETTINGS.assistant.name ? 'المساعد العقاري' : name);

export const say = (lang: Lang): Phrases => (lang === 'ar' ? AR : EN);
