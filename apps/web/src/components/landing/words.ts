import type { LandingLanguage } from '@re/shared';

/** The words the website itself puts on a landing page, in each language a page can be in. */
const en = {
  name: 'Name', phone: 'Phone or WhatsApp', code: 'Country code', email: 'Email', message: 'Message', choose: 'Choose', send: 'Send', sending: 'Sending…',
  privacy: 'We only use your details to reply to you.', privacyLink: 'Privacy notice',
  thanks: 'Thank you. We’ll be in touch shortly.', brochureThanks: 'Thank you. Your brochure is ready, and an advisor will be in touch.', brochure: 'Download the brochure',
  preview: 'This is a preview, so the form doesn’t send.', contact: 'Get in touch', call: 'Call', register: 'Register', menu: 'Menu', home: 'Home', chat: 'Chat on WhatsApp',
  maps: 'Open in Google Maps', askLayout: 'Ask about this layout', unit: 'Type', size: 'Size', price: 'Starting price', ask: 'Check availability',
  days: 'days', hours: 'hours', minutes: 'minutes', seconds: 'seconds', ended: 'This offer has ended.',
  permit: 'Advertising permit', permitQr: 'Permit QR code: scan to check this advert', orn: 'ORN', developer: 'Developer', project: 'Project registration', escrow: 'Escrow account',
  leader: 'Team leader', consultant: 'Property consultant',
};
type Words = typeof en;
const ar: Words = {
  name: 'الاسم', phone: 'الهاتف أو واتساب', code: 'رمز الدولة', email: 'البريد الإلكتروني', message: 'رسالتك', choose: 'اختر', send: 'إرسال', sending: 'جارٍ الإرسال…',
  privacy: 'نستخدم بياناتك للرد عليك فقط.', privacyLink: 'إشعار الخصوصية',
  thanks: 'شكرًا لك. سنتواصل معك قريبًا.', brochureThanks: 'شكرًا لك. الكتيّب جاهز للتنزيل، وسيتواصل معك أحد مستشارينا.', brochure: 'تنزيل الكتيّب',
  preview: 'هذه معاينة، لذلك لا يُرسل النموذج.', contact: 'تواصل معنا', call: 'اتصال', register: 'سجّل اهتمامك', menu: 'القائمة', home: 'الرئيسية', chat: 'تواصل عبر واتساب',
  maps: 'فتح في خرائط Google', askLayout: 'استفسر عن هذا المخطط', unit: 'النوع', size: 'المساحة', price: 'السعر ابتداءً من', ask: 'تحقق من التوفر',
  days: 'يوم', hours: 'ساعة', minutes: 'دقيقة', seconds: 'ثانية', ended: 'انتهى هذا العرض.',
  permit: 'رقم تصريح الإعلان', permitQr: 'رمز الاستجابة السريعة للتصريح: امسحه للتحقق من الإعلان', orn: 'رقم تسجيل المكتب', developer: 'المطوّر', project: 'رقم تسجيل المشروع', escrow: 'حساب الضمان',
  leader: 'قائد فريق', consultant: 'مستشار عقاري',
};
const WORDS: Record<LandingLanguage, Words> = { en, ar };
export const wordsFor = (lang?: LandingLanguage): Words => WORDS[lang ?? 'en'] ?? en;

/** The form's own messages come back from the server in English; an Arabic page shows them in Arabic. */
const ERRORS_AR: [RegExp, string][] = [
  [/^Please tell us your name|name is too long/, 'يرجى كتابة اسمك.'],
  [/phone number or an email/, 'يرجى ترك رقم هاتف أو بريد إلكتروني لنتمكن من الرد.'],
  [/phone number doesn/, 'رقم الهاتف غير صحيح. يرجى التحقق من الرقم ورمز الدولة.'],
  [/email address/, 'البريد الإلكتروني غير صحيح.'],
  [/few messages/, 'وصلتنا منك عدة رسائل. يرجى المحاولة بعد دقيقة.'],
  [/check your details/, 'يرجى التحقق من بياناتك والمحاولة مرة أخرى.'],
  [/./, 'تعذّر الإرسال. يرجى الاتصال بنا مباشرة.'],
];
export const errorIn = (lang: LandingLanguage | undefined, message: string) => (lang === 'ar' ? ERRORS_AR.find(([p]) => p.test(message))![1] : message);
