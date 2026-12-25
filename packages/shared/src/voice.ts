import type { Lang } from './languages.js';

/**
 * Voice calls: turning speech into text the assistant can use and back, and the rules for phoning people.
 *
 * The phone rules follow the UAE's telemarketing regulations (Cabinet Resolutions 56 and 57 of 2024): prior
 * approval, the company's own local number, no numbers on the Do Not Call Registry, 9 am to 6 pm,
 * at most one more try a day and two a week, none after a no, a recording that is announced, and
 * asking whether to go on. They are the least that applies, not legal advice.
 */
export const CALL_STATES = ['starting', 'live', 'ended', 'missed', 'failed'] as const;
export type CallState = (typeof CALL_STATES)[number];
export const CALL_ENDS = ['caller', 'assistant', 'time', 'refused', 'opted_out', 'no_answer', 'error', 'silence'] as const;
export type CallEnd = (typeof CALL_ENDS)[number];
export const CONSENT_WAYS = ['website_form', 'chat', 'message', 'in_person', 'their_call'] as const;
export type ConsentWay = (typeof CONSENT_WAYS)[number];
/** The registry changes, so a check older than this doesn't count. */
export const DNCR_CHECK_DAYS = 30;
/** The legal window. A brokerage can only make it shorter. */
export const LEGAL_CALL_HOURS = { from: '09:00', to: '18:00' } as const;

export type CallBlock = 'off' | 'approval' | 'number' | 'line' | 'recording' | 'no_phone' | 'consent' | 'dncr' | 'opted_out' | 'refused' | 'hours' | 'today' | 'week' | 'busy';
export const CALL_BLOCK_WORDS: Record<CallBlock, string> = {
  off: 'Phone calls by the assistant are switched off',
  approval: 'The telemarketing approval number isn\'t filled in under Assistant',
  number: 'The company\'s own UAE number for these calls isn\'t filled in under Assistant',
  line: 'No phone line is connected',
  recording: 'Call recording isn\'t set up, and these calls have to be recorded',
  no_phone: 'There is no UAE phone number on the lead',
  consent: 'They haven\'t agreed to be called',
  dncr: `Their number hasn't been checked against the Do Not Call Registry in the last ${DNCR_CHECK_DAYS} days`,
  opted_out: 'They asked not to be contacted',
  refused: 'They said no on an earlier call',
  hours: 'It is outside calling hours',
  today: 'They were already called today',
  week: 'They were already called twice this week',
  busy: 'A call with them is going on',
};

export interface CallCheck {
  now: Date;
  on: boolean;
  approval: string;
  number: string;
  from: string;
  to: string;
  line: boolean;
  recording: boolean;
  phone: string | null;
  consent: { at: Date; revokedAt: Date | null } | null;
  dncrCheckedAt: Date | null;
  optedOut: boolean;
  /** Earlier phone calls to this person, newest first. */
  earlier: { at: Date; state: CallState; end: CallEnd | null }[];
}

const dubai = (d: Date) => new Date(d.getTime() + 4 * 3_600_000).toISOString();

/** Everything that stands in the way of phoning someone now. Nothing means it may go ahead. */
export function callBlocks(c: CallCheck): CallBlock[] {
  const out: CallBlock[] = [];
  if (!c.on) out.push('off');
  if (!c.approval.trim()) out.push('approval');
  if (!isUaeNumber(c.number)) out.push('number');
  if (!c.line) out.push('line');
  if (!c.recording) out.push('recording');
  if (!isUaeNumber(c.phone)) out.push('no_phone');
  if (!c.consent || c.consent.revokedAt || c.consent.at > c.now) out.push('consent');
  if (!c.dncrCheckedAt || c.now.getTime() - c.dncrCheckedAt.getTime() > DNCR_CHECK_DAYS * 86_400_000 || c.dncrCheckedAt > c.now) out.push('dncr');
  if (c.optedOut) out.push('opted_out');
  if (c.earlier.some((e) => e.end === 'refused' || e.end === 'opted_out')) out.push('refused');
  const time = dubai(c.now).slice(11, 16);
  const from = c.from > LEGAL_CALL_HOURS.from ? c.from : LEGAL_CALL_HOURS.from;
  const to = c.to < LEGAL_CALL_HOURS.to ? c.to : LEGAL_CALL_HOURS.to;
  if (time < from || time >= to) out.push('hours');
  const day = dubai(c.now).slice(0, 10);
  if (c.earlier.some((e) => e.state === 'starting' || e.state === 'live')) out.push('busy');
  if (c.earlier.some((e) => dubai(e.at).slice(0, 10) === day)) out.push('today');
  if (c.earlier.filter((e) => c.now.getTime() - e.at.getTime() < 7 * 86_400_000).length >= 2) out.push('week');
  return out;
}

/** A UAE number in its full form, however it was typed: 050 123 4567, 00971…, +971 (50)…. Null for any other. */
export function uaeNumber(v: string | null | undefined): string | null {
  const d = (v ?? '').replace(/[\s().-]/g, '').replace(/^00/, '+').replace(/^971/, '+971').replace(/^0(?=[2-9])/, '+971').replace(/^\+9710/, '+971');
  return /^\+971(5\d{8}|[2-46-9]\d{7})$/.test(d) ? d : null;
}
export const isUaeNumber = (v: string | null | undefined) => uaeNumber(v) !== null;

// ─── Speech ─────────────────────────────────────────────────────────────

const DIGITS: Record<string, string> = {
  zero: '0', oh: '0', o: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  صفر: '0', واحد: '1', اثنان: '2', اثنين: '2', إثنين: '2', ثلاثة: '3', ثلاث: '3', أربعة: '4', اربعة: '4', أربع: '4', خمسة: '5', خمس: '5', ستة: '6', ست: '6', سبعة: '7', سبع: '7', ثمانية: '8', ثماني: '8', تسعة: '9', تسع: '9',
};
const REPEAT: Record<string, number> = { double: 2, triple: 3, دبل: 2 };

/**
 * What was heard, written the way people type it: "oh five oh, one two three, double four five six"
 * becomes 0501234456, and "omar at example dot com" an email address. Single number words in a
 * sentence stay as they are.
 */
export function heardToText(heard: string): string {
  const mail = heard.replace(/([\p{L}\p{N}._-]+)\s+(?:at|آت|ات)\s+((?:[\p{L}\p{N}-]+\s+(?:dot|دوت|نقطة)\s+)+[a-z]{2,})(?![\p{L}])/giu, (_m, who: string, host: string) => `${who}@${host.replace(/\s+(?:dot|دوت|نقطة)\s+/giu, '.')}`.toLowerCase());
  const tokens = mail.split(/(\s+|[,،.;-]+)/);
  const out: string[] = [];
  let run: string[] = [];
  let raw: string[] = [];
  const flush = () => {
    const digits = run.join('');
    const gap = /^\s*$/.test(raw.at(-1) ?? '') || /^[,،.;-]+$/.test(raw.at(-1) ?? '') ? raw.pop()! : '';
    out.push(digits.length >= 7 ? digits : raw.join(''), gap);
    run = [];
    raw = [];
  };
  let times = 0;
  for (const t of tokens) {
    const w = t.toLowerCase();
    const isGap = /^(\s+|[,،.;-]+)?$/.test(t);
    const d = DIGITS[w] ?? (/^\+?\d+$/.test(w) ? w : undefined);
    if (d !== undefined) { run.push(times ? d.repeat(times) : d); raw.push(t); times = 0; continue; }
    if (REPEAT[w]) { raw.push(t); times = REPEAT[w]; continue; }
    if (isGap && raw.length) { raw.push(t); continue; }
    if (raw.length) flush();
    times = 0;
    out.push(t);
  }
  if (raw.length) flush();
  return out.join('').replace(/\s+/g, ' ').trim();
}

const million = (n: number, lang: Lang): string => {
  const k = Math.round(n);
  if (k >= 1_000_000 && k % 1_000 === 0) return lang === 'ar' ? `${k / 1_000_000} مليون درهم` : `${k / 1_000_000} million dirhams`;
  return lang === 'ar' ? `${k.toLocaleString('en-US')} درهم` : `${k.toLocaleString('en-US')} dirhams`;
};

/** A reply as it should be said aloud: no reference codes, prices the way people say them. */
export function toSpeech(text: string, lang: Lang): string {
  return text
    .replace(/\s*\(?\b[A-Z]{2,8}(?:-[A-Z]{1,3})?(?:-\d{2,6}){1,3}\b\)?/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/AED\s?([\d,]+(?:\.\d+)?)/g, (_m, n: string) => million(Number(n.replace(/,/g, '')), lang))
    .replace(/([\d,]+(?:\.\d+)?)\s?درهم/g, (_m, n: string) => million(Number(n.replace(/,/g, '')), lang))
    .replace(/\bsq\.? ?ft\b/gi, 'square feet')
    .replace(/(\d)\s*%/g, lang === 'ar' ? '$1 بالمئة' : '$1 percent')
    .replace(/\s*·\s*/g, ', ')
    .replace(/[()]/g, ' ')
    .replace(/\s+([,.!?؟،])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A phone number read back digit by digit, in groups. */
export function sayNumber(phone: string): string {
  const d = (uaeNumber(phone) ?? phone).replace(/^\+971/, '0').replace(/\D/g, '');
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).map((g) => g.split('').join(' ')).join(', ');
}

const YES = /^(?:\W*)(yes|yeah|yep|sure|ok|okay|go ahead|of course|fine|please do|نعم|اي|ايوه|أيوا|تفضل|تمام|اوكي|موافق|حسنا)(?![\p{L}])/iu;
const NO = /(?<![\p{L}])(no|nope|not now|not interested|busy|don't call|do not call|stop|remove me|لا|مشغول|غير مهتم|لا تتصل|لا أريد)(?![\p{L}])/iu;
/** Their answer to "may I go on?": anything that holds a no is a no. */
export function yesOrNo(text: string): 'yes' | 'no' | null {
  if (NO.test(text.replace(/\bno problem\b/gi, 'yes'))) return 'no';
  return YES.test(text.replace(/\bno problem\b/gi, 'yes')) ? 'yes' : null;
}

type VoiceWords = {
  hello: (name: string, brokerage: string) => string;
  phoneHello: (name: string, brokerage: string, about: string) => string;
  askAgain: string;
  refused: string;
  goodbye: string;
  time: string;
  stillThere: string;
  readBack: (number: string) => string;
  passed: (who: string | null) => string;
  askNumber: string;
  askMessage: string;
  messageHello: (name: string, brokerage: string) => string;
  trouble: string;
  options: (list: string[]) => string;
};
/** The default name is a description, so it takes a "the" in a sentence. */
const called = (n: string) => (n === 'Property assistant' ? 'the property assistant' : n);
export const VOICE_WORDS: Record<Lang, VoiceWords> = {
  en: {
    hello: (n, b) => `Hello, I'm ${called(n)}, an automated assistant for ${b}, not a person. What we say is written down so our team can help you. What are you looking for?`,
    messageHello: (n, b) => `Hello, I'm ${called(n)}, an automated assistant for ${b}, not a person. What we say is written down for our team. Tell me your name, your number and what you need, and an advisor will call you back.`,
    phoneHello: (n, b, a) => `Hello, this is ${called(n)}, an automated assistant calling for ${b}, not a person. I'm calling about ${a}. This call is recorded. Is it all right to go on?`,
    askAgain: 'Sorry, I didn\'t catch that. Shall I go on? Please say yes or no.',
    refused: 'No problem. We won\'t call you again. Goodbye.',
    goodbye: 'Thank you for calling. Goodbye.',
    time: 'We\'ve reached the time limit for this call. An advisor can carry on with you. Goodbye.',
    stillThere: 'Are you still there?',
    readBack: (n) => `I have your number as ${n}. Tell me if that's wrong.`,
    passed: (w) => `Thank you. ${w ?? 'One of our advisors'} will call you back.`,
    askNumber: 'Which name and phone number should the advisor use to call you back?',
    askMessage: 'Thank you. What would you like me to pass on to your advisor?',
    trouble: 'Sorry, something went wrong on our side. Please try again, or call our office.',
    options: (l) => `For example, ${l.slice(0, -1).join(', ')}${l.length > 1 ? ' or ' : ''}${l.at(-1)}.`,
  },
  ar: {
    hello: (n, b) => `مرحبًا، أنا ${n}، مساعد آلي لدى ${b} ولست شخصًا. يتم تدوين ما نقوله ليتمكن فريقنا من مساعدتك. عمّ تبحث؟`,
    messageHello: (n, b) => `مرحبًا، أنا ${n}، مساعد آلي لدى ${b} ولست شخصًا. يتم تدوين ما نقوله لفريقنا. أخبرني باسمك ورقمك وما تحتاجه، وسيتصل بك أحد مستشارينا.`,
    phoneHello: (n, b, a) => `مرحبًا، معك ${n}، مساعد آلي يتصل نيابة عن ${b} ولست شخصًا. أتصل بخصوص ${a}. هذه المكالمة مسجلة. هل يمكنني المتابعة؟`,
    askAgain: 'عذرًا، لم أسمع جيدًا. هل أتابع؟ قل نعم أو لا من فضلك.',
    refused: 'لا بأس. لن نتصل بك مرة أخرى. مع السلامة.',
    goodbye: 'شكرًا لاتصالك. مع السلامة.',
    time: 'انتهى الوقت المحدد لهذه المكالمة. يمكن لأحد مستشارينا أن يتابع معك. مع السلامة.',
    stillThere: 'هل ما زلت معي؟',
    readBack: (n) => `سجلت رقمك ${n}. أخبرني إن كان غير صحيح.`,
    passed: (w) => `شكرًا لك. سيتصل بك ${w ?? 'أحد مستشارينا'}.`,
    askNumber: 'ما الاسم ورقم الهاتف الذي نتصل بك عليه؟',
    askMessage: 'شكرًا لك. ما الذي تود أن أنقله إلى مستشارك؟',
    trouble: 'عذرًا، حدث خطأ من جانبنا. يرجى المحاولة مرة أخرى أو الاتصال بمكتبنا.',
    options: (l) => `مثلًا ${l.slice(0, -1).join('، ')}${l.length > 1 ? ' أو ' : ''}${l.at(-1)}.`,
  },
};
