/**
 * Arabic for the invented demo brokerage's content, keyed by the English it stands for. Written by
 * software, so the demo stores it as "not checked yet", which is how the admin panel shows it.
 */
import type { TranslatableEntity } from '@re/shared';

const TEXT: Record<string, string> = {
  // The brokerage
  'Larkmoor Homes': 'لاركمور للعقارات',
  'Find a home that fits your life in Dubai': 'اعثر على منزل يناسب حياتك في دبي',
  'Homes to buy and rent in Dubai': 'عقارات للشراء والإيجار في دبي',
  'Clear prices, real permits, one person to call': 'أسعار واضحة وتصاريح حقيقية وشخص واحد تتصل به',
  'Example Tower, Business Bay, Dubai': 'برج المثال، الخليج التجاري، دبي',
  'Demonstration site: the company, people, homes and prices are invented.': 'موقع تجريبي: الشركة والأشخاص والعقارات والأسعار كلها غير حقيقية.',
  'Search homes to buy and rent, compare new projects, and book a viewing with someone who knows the area.': 'ابحث عن عقارات للشراء والإيجار، وقارن المشاريع الجديدة، واحجز معاينة مع شخص يعرف المنطقة.',
  'About Larkmoor Homes': 'عن لاركمور للعقارات',
  'An invented brokerage, used to show how this website works.': 'شركة وساطة غير حقيقية تُستخدم لعرض طريقة عمل هذا الموقع.',
  // Areas
  'Dubai Marina': 'دبي مارينا', 'Palm Jumeirah': 'نخلة جميرا', JBR: 'جي بي آر', 'Downtown Dubai': 'وسط مدينة دبي', 'Business Bay': 'الخليج التجاري', 'Dubai Hills Estate': 'دبي هيلز استيت', 'Jumeirah Village Circle': 'قرية جميرا الدائرية',
  // Listings
  'Marina view 2 bedroom with study': 'شقة بغرفتي نوم ومكتب وإطلالة على المارينا',
  'Furnished 1 bedroom near the tram': 'شقة مفروشة بغرفة نوم قرب الترام',
  'Signature villa on the fronds': 'فيلا مميزة على سعف النخلة',
  'Beachfront 3 bedroom in JBR': 'شقة بثلاث غرف نوم على الشاطئ في جي بي آر',
  'Burj view 1 bedroom, high floor': 'شقة بغرفة نوم في طابق مرتفع وإطلالة على البرج',
  'Canal-facing office, fitted': 'مكتب مجهّز يطل على القناة',
  'Family townhouse beside the park': 'تاون هاوس عائلي بجانب الحديقة',
  'Studio with pool view': 'استوديو بإطلالة على المسبح',
  'Off-plan 2 bedroom, handover 2028': 'شقة بغرفتي نوم على الخارطة، التسليم 2028',
  'Marina 2 bedroom with sea view': 'شقة بغرفتي نوم في المارينا وإطلالة على البحر',
  '2 bedroom by the Marina Walk': 'شقة بغرفتي نوم بجانب ممشى المارينا',
  // Content
  'Buying in Dubai: the first five steps': 'الشراء في دبي: الخطوات الخمس الأولى',
  'From mortgage pre-approval to the transfer day, what happens and when.': 'من الموافقة المبدئية على التمويل حتى يوم نقل الملكية، ماذا يحدث ومتى.',
  'Living in Dubai Marina': 'العيش في دبي مارينا',
  'Waterfront towers, the tram, and the beach a short walk away.': 'أبراج على الواجهة المائية والترام والشاطئ على مسافة قصيرة سيرًا.',
  'Living in Dubai Hills Estate': 'العيش في دبي هيلز استيت',
  'Parks, schools and family villas close to the city.': 'حدائق ومدارس وفلل عائلية قريبة من المدينة.',
  'A green, planned community with a large park, a mall and well-rated schools.': 'مجمّع مخطط كثير الخضرة فيه حديقة كبيرة ومركز تسوق ومدارس ذات تقييم جيد.',
  'Canal Residences': 'كنال ريزيدنسز',
  'Off-plan one to three bedroom homes on the canal, handover 2028.': 'وحدات على الخارطة من غرفة إلى ثلاث غرف نوم على القناة، التسليم 2028.',
  'Example Developments': 'شركة المثال للتطوير',
  'Business Bay, Dubai': 'الخليج التجاري، دبي', 'Dubai Hills Estate, Dubai': 'دبي هيلز استيت، دبي',
  'Q2 2028': 'الربع الثاني 2028', 'Q1 2029': 'الربع الأول 2029',
  'Hillside Villas': 'هيلسايد فيلاز',
  'Sample off-plan four and five bedroom villas by the park, handover 2029.': 'فلل نموذجية على الخارطة بأربع وخمس غرف نوم بجانب الحديقة، التسليم 2029.',
  'A second sample project. Replace it with a real launch.': 'مشروع نموذجي ثانٍ. استبدله بمشروع حقيقي.',
  'Chloe M.': 'كلوي م.',
  'Sara found us a flat within a week and handled everything with the landlord.': 'وجدت لنا سارة شقة خلال أسبوع وتولّت كل شيء مع المالك.',
  'What fees should I expect when renting?': 'ما الرسوم التي يجب أن أتوقعها عند الاستئجار؟',
  'Usually a 5% agency fee, a security deposit of 5% (unfurnished) and Ejari registration.': 'عادةً رسوم وكالة بنسبة 5٪ وتأمين بنسبة 5٪ (لغير المفروش) وتسجيل إيجاري.',
  // Advisors
  'Daniel Costa': 'دانيال كوستا', 'Priya Nair': 'بريا ناير', 'Sara Khalil': 'سارة خليل', 'James Whitaker': 'جيمس ويتاكر', 'Mei Lin': 'مي لين', 'Rahul Menon': 'راهول مينون', 'Fatima Zahra': 'فاطمة الزهراء', 'Ivan Petrov': 'إيفان بتروف',
};

/** Longer texts, by how their English begins. */
const LONG: [string, string][] = [
  ['Larkmoor Homes is a made-up company.', 'لاركمور للعقارات شركة غير حقيقية. فريقها وعقاراتها وآراء عملائها بيانات نموذجية، حتى ترى كيف يعمل الموقع ونظام المكتب مع محتوى يشبه الواقع.\n\n## ماذا يفعل الفريق\nنساعد الناس على شراء العقارات واستئجارها وبيعها وتأجيرها في أنحاء دبي، ونشرح المشاريع الجديدة قبل أن يوقّع أحد.\n\n## أين نعمل\nدبي مارينا ونخلة جميرا وجي بي آر ووسط مدينة دبي والخليج التجاري ودبي هيلز استيت وقرية جميرا الدائرية.'],
  ['## 1. Get pre-approved', '## 1. احصل على موافقة مبدئية\nاعرف ميزانيتك قبل المعاينة.\n\n## 2. اختر المناطق\nالمواصلات والمدارس ورسوم الخدمات أهم من الإطلالة.\n\n## 3. عاين وقدّم عرضك\nيعدّ مستشارك العرض والنموذج F.\n\n## 4. العربون وشهادة عدم الممانعة\nالعربون المعتاد 10٪، ويصدر المطوّر شهادة عدم الممانعة.\n\n## 5. نقل الملكية\nفي مكتب أمين التسجيل بعد دفع رسوم دائرة الأراضي والأملاك.'],
  ['Dubai Marina suits people', 'تناسب دبي مارينا من يرغب في السير إلى الواجهة المائية والمقاهي والشاطئ.\n\nتوقّع ازدحامًا أكبر في عطلات نهاية الأسبوع وإيجارات أعلى على طول الممشى.'],
  ['A sample project to show how project pages look.', 'مشروع نموذجي يوضح شكل صفحات المشاريع. استبدله بمشروع حقيقي.\n\n## الموقع\nعلى الماء في الخليج التجاري، على مسافة قصيرة بالسيارة من وسط المدينة.'],
];

const LISTING = /^(.+)\. Bright, well kept and close to everything (.+) has to offer\. Viewings by appointment\.$/;

/** The Arabic for an item's English fields; fields with none are left out. */
export function demoArabic(_: TranslatableEntity, english: Record<string, string>): Record<string, string> {
  const of = (text: string): string | undefined => {
    if (TEXT[text]) return TEXT[text];
    const m = LISTING.exec(text);
    if (m && TEXT[m[1]] && TEXT[m[2]]) return `${TEXT[m[1]]}. عقار مضيء ومعتنى به وقريب من كل ما تقدمه ${TEXT[m[2]]}. المعاينة بموعد مسبق.`;
    return LONG.find(([start]) => text.startsWith(start))?.[1];
  };
  return Object.fromEntries(Object.entries(english).flatMap(([k, v]) => { const a = of(v); return a ? [[k, a]] : []; }));
}
