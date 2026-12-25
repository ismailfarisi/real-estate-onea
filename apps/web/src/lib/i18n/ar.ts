/**
 * Arabic. WRITTEN BY SOFTWARE, NOT YET READ BY AN ARABIC SPEAKER: have one read the whole site in
 * Arabic before it opens, correct the words here, and then set REVIEWED to true.
 *
 * Each English text the site uses is on the left, word for word; its Arabic is on the right. {words in
 * braces} are filled in by the page and must stay as they are. A key starting "(headline)" is for
 * a headline or a step's name whose English word means something else elsewhere. Texts with a number carry the Arabic
 * forms: one, two, few (3 to 10), many (11 to 99) and other. A test checks that none is missing.
 */
import type { Dictionary } from './dictionaries';

export const REVIEWED = false;

export const ar: Dictionary = {
  interactive: {
    // The property assistant
    'Ask our assistant': 'اسأل مساعدنا', 'Property assistant': 'المساعد العقاري', 'Automated. An advisor can join at any time.': 'مساعد آلي، ويمكن لأحد مستشارينا الانضمام في أي وقت.', 'Close the chat': 'إغلاق المحادثة',
    'I’m an automated assistant for {brokerage}. Tell me what you’re looking for, like “2 bedrooms in Dubai Marina under 2 million”.': 'أنا مساعد آلي لدى {brokerage}. أخبرني بما تبحث عنه، مثل «غرفتا نوم في دبي مارينا بأقل من 2 مليون».',
    'Writing a reply': 'جارٍ كتابة الرد', 'An advisor is checking the reply. It will appear here.': 'يراجع أحد مستشارينا الرد وسيظهر هنا.', 'An advisor has this chat now and will reply here.': 'يتابع أحد مستشارينا هذه المحادثة وسيرد عليك هنا.',
    'Your message': 'رسالتك', 'Write a message': 'اكتب رسالة', 'Chats are saved so our team can help.': 'تُحفظ المحادثات ليتمكن فريقنا من مساعدتك.', 'Start again': 'البدء من جديد',
    'Tell me about this home': 'أخبرني عن هذا العقار', 'Book a viewing of this home': 'أريد حجز موعد معاينة لهذا العقار', 'Show me homes like this': 'أرني عقارات مشابهة', 'I want to buy': 'أريد الشراء', 'I want to rent': 'أريد الإيجار', 'Speak to an advisor': 'أريد التحدث مع مستشار',
    'That was a lot of messages at once. Please wait a minute and try again.': 'أرسلت رسائل كثيرة في وقت قصير. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.', 'Please keep the message under 1,500 characters.': 'يرجى ألا تزيد الرسالة على 1500 حرف.',
    'This chat has ended. Send your message again to start a new one.': 'انتهت هذه المحادثة. أرسل رسالتك مرة أخرى لبدء محادثة جديدة.', 'We couldn’t send that. Please try again, or call us.': 'تعذّر إرسال رسالتك. حاول مرة أخرى أو اتصل بنا.',
    Advisor: 'مستشار', 'You wrote:': 'كتبت:', 'Assistant:': 'المساعد:', 'No longer on our site': 'لم يعد معروضًا على موقعنا', 'The price has changed since this message.': 'تغيّر السعر منذ هذه الرسالة.', 'Different:': 'مختلف:',
    'Handover by': 'التسليم حتى', 'Handover by {year}': 'التسليم حتى {year}',
    // Calls with the assistant
    Talk: 'تحدّث', 'to the assistant': 'مع المساعد', 'You’ll speak with an automated assistant, not a person. We keep a written copy of what is said so our team can help. We don’t record the sound.': 'ستتحدث مع مساعد آلي وليس مع شخص. نحتفظ بنسخة مكتوبة مما يُقال ليتمكن فريقنا من مساعدتك، ولا نسجّل الصوت.',
    'Your browser will ask to use your microphone.': 'سيطلب متصفحك الإذن باستخدام الميكروفون.', 'What is said on the call': 'ما يُقال في المكالمة', 'You said:': 'قلت:', 'Calling…': 'جارٍ الاتصال…', 'On the call': 'المكالمة جارية', 'The call has ended.': 'انتهت المكالمة.',
    Mute: 'كتم الصوت', Unmute: 'إلغاء الكتم', 'End the call': 'إنهاء المكالمة', 'Write instead': 'الكتابة بدلًا من ذلك', 'Call again': 'اتصل مرة أخرى', 'Start the call': 'بدء المكالمة',
    'We can’t hear you: this page isn’t allowed to use your microphone. You can allow it in your browser, or write to us instead.': 'لا يمكننا سماعك لأن هذه الصفحة غير مسموح لها باستخدام الميكروفون. يمكنك السماح بذلك من المتصفح أو الكتابة إلينا.',
    'All our lines are busy. Please try again in a few minutes, or write to us instead.': 'جميع الخطوط مشغولة. حاول مرة أخرى بعد بضع دقائق أو اكتب إلينا.', 'The call didn’t go through. Please try again, or write to us instead.': 'لم تتم المكالمة. حاول مرة أخرى أو اكتب إلينا.',
    // Everywhere
    'Sending…': 'جارٍ الإرسال…', Send: 'إرسال', Close: 'إغلاق', Back: 'رجوع', Next: 'التالي', Update: 'تحديث', Any: 'الكل', Min: 'من', Max: 'إلى', Map: 'الخريطة', Studio: 'استوديو', 'Not sure': 'لست متأكدًا',
    'Try again': 'حاول مرة أخرى', 'Contact us': 'تواصل معنا', 'Reference {code}': 'الرمز المرجعي {code}',
    'We couldn’t load this page': 'تعذّر تحميل هذه الصفحة',
    'Please try again in a moment, or call or WhatsApp us and we’ll help straight away.': 'يرجى المحاولة بعد لحظات، أو اتصل بنا أو راسلنا عبر واتساب وسنساعدك فورًا.',
    // Prices and sizes
    'AED {n}': '{n} درهم', 'Price on request': 'السعر عند الطلب', 'On request': 'عند الطلب',
    '{price} / year': '{price} سنويًا', '{price} / month': '{price} شهريًا', '{price} / week': '{price} أسبوعيًا', '{price} / day': '{price} يوميًا', '{price} / sq ft': '{price} للقدم المربعة',
    '{n} sq ft': '{n} قدم مربعة', '{min} to {max}': '{min} إلى {max}', 'From {price}': 'من {price}', 'Up to {price}': 'حتى {price}',
    // Home cards
    'For sale': 'للبيع', 'For rent': 'للإيجار', 'Off-plan': 'على الخارطة', 'Off plan': 'على الخارطة', Ready: 'جاهز',
    '{n} beds': { one: 'غرفة نوم واحدة', two: 'غرفتا نوم', few: '{n} غرف نوم', many: '{n} غرفة نوم', other: '{n} غرفة نوم' },
    '{n} baths': { one: 'حمّام واحد', two: 'حمّامان', few: '{n} حمّامات', many: '{n} حمّامًا', other: '{n} حمّام' },
    '{n} photos': { one: 'صورة واحدة', two: 'صورتان', few: '{n} صور', many: '{n} صورة', other: '{n} صورة' },
    video: 'فيديو', 'Listed today': 'أُدرج اليوم', 'Listed yesterday': 'أُدرج أمس', 'Listed on {date}': 'أُدرج في {date}',
    'Listed {n} days ago': { one: 'أُدرج قبل يوم', two: 'أُدرج قبل يومين', few: 'أُدرج قبل {n} أيام', many: 'أُدرج قبل {n} يومًا', other: 'أُدرج قبل {n} يوم' },
    'Call about {title}': 'اتصل بشأن {title}', 'WhatsApp about {title}': 'راسلنا عبر واتساب بشأن {title}', 'Hello, I\'m interested in {reference}: {title}': 'مرحبًا، أنا مهتم بالعقار {reference}: {title}',
    // Property types
    Apartment: 'شقة', Villa: 'فيلا', Townhouse: 'تاون هاوس', Penthouse: 'بنتهاوس', Duplex: 'دوبلكس', Land: 'أرض', Office: 'مكتب', Retail: 'محل تجاري', Warehouse: 'مستودع',
    Apartments: 'شقق', Villas: 'فلل', Townhouses: 'منازل تاون هاوس', Penthouses: 'شقق بنتهاوس', Duplexes: 'شقق دوبلكس', Offices: 'مكاتب', Warehouses: 'مستودعات',
    // Filters
    Filters: 'الفلاتر', 'Filter results': 'تصفية النتائج', 'Close filters': 'إغلاق الفلاتر', 'Clear all': 'مسح الكل', 'More filters': 'فلاتر إضافية', 'Fewer filters': 'فلاتر أقل', 'Counting…': 'جارٍ العدّ…', 'Show results': 'عرض النتائج',
    'Show {n} properties': { zero: 'لا توجد عقارات', one: 'عرض عقار واحد', two: 'عرض عقارين', few: 'عرض {n} عقارات', many: 'عرض {n} عقارًا', other: 'عرض {n} عقار' },
    Keyword: 'كلمة البحث', 'Building or community': 'المبنى أو المجمّع', Bedrooms: 'غرف النوم', 'Fewest bedrooms': 'أقل عدد لغرف النوم', 'Most bedrooms': 'أكبر عدد لغرف النوم',
    'Rent (AED)': 'الإيجار (درهم)', 'Price (AED)': 'السعر (درهم)', 'Lowest price in AED': 'أدنى سعر بالدرهم', 'Highest price in AED': 'أعلى سعر بالدرهم',
    Sort: 'الترتيب', Newest: 'الأحدث', 'Lowest price': 'الأقل سعرًا', 'Highest price': 'الأعلى سعرًا', 'Biggest first': 'الأكبر مساحة',
    Location: 'الموقع', 'Find an area': 'ابحث عن منطقة', 'Property type': 'نوع العقار', Bathrooms: 'الحمّامات', 'Size (sq ft)': 'المساحة (قدم مربعة)', 'Smallest size in sq ft': 'أصغر مساحة بالقدم المربعة', 'Biggest size in sq ft': 'أكبر مساحة بالقدم المربعة',
    Completion: 'حالة الإنجاز', 'Rent paid': 'سداد الإيجار', Yearly: 'سنوي', Monthly: 'شهري', Weekly: 'أسبوعي', Daily: 'يومي', Furnishing: 'التأثيث', Furnished: 'مفروش', Unfurnished: 'غير مفروش', 'Partly furnished': 'مفروش جزئيًا', Partly: 'جزئيًا', Amenities: 'المرافق',
    'Studio or more': 'استوديو أو أكثر', '{min} to {max} beds': 'من {min} إلى {max} غرف نوم', '{n}+ beds': '{n}+ غرف نوم', 'Up to {n} beds': 'حتى {n} غرف نوم', '{n}+ baths': '{n}+ حمّامات',
    'Paid yearly': 'يُدفع سنويًا', 'Paid monthly': 'يُدفع شهريًا', 'Paid weekly': 'يُدفع أسبوعيًا', 'Paid daily': 'يُدفع يوميًا',
    // A home's page
    'Back to results': 'العودة إلى النتائج', 'More homes like this': 'عقارات مشابهة', Share: 'مشاركة', 'Link copied': 'تم نسخ الرابط', 'Copy this link': 'انسخ هذا الرابط', Save: 'حفظ', Saved: 'محفوظ',
    'Save this home': 'حفظ هذا العقار', 'Remove from saved homes': 'إزالة من العقارات المحفوظة', 'Saved homes': 'العقارات المحفوظة', 'Saved homes, {n}': 'العقارات المحفوظة: {n}', 'Read more': 'اقرأ المزيد', 'Show less': 'عرض أقل',
    'Open photo {n} of {total}': 'افتح الصورة {n} من {total}', 'Photo {n} of {total}, open full screen': 'الصورة {n} من {total}، افتحها بملء الشاشة', 'Photo {n}': 'الصورة {n}', 'Previous photo': 'الصورة السابقة', 'Next photo': 'الصورة التالية',
    '{title}: photos': '{title}: الصور', '{title}, photo {n}': '{title}، الصورة {n}', '{title}: video': '{title}: فيديو', 'Floor plan': 'مخطط الطابق', 'Floor plan {n}': 'مخطط الطابق {n}',
    'Zoom in': 'تكبير', 'Zoom out': 'تصغير',
    // Mortgage calculator
    Deposit: 'الدفعة الأولى', 'Deposit percentage slider': 'نسبة الدفعة الأولى', 'Loan term': 'مدة التمويل', 'Interest rate': 'نسبة الفائدة', '% a year': '٪ سنويًا', 'Monthly repayment': 'القسط الشهري', Loan: 'مبلغ التمويل', 'Total interest': 'إجمالي الفائدة',
    '{n} years': { one: 'سنة واحدة', two: 'سنتان', few: '{n} سنوات', many: '{n} سنة', other: '{n} سنة' },
    'The deposit has to be at least {min}% of the price for this home.': 'يجب ألا تقل الدفعة الأولى عن {min}٪ من سعر هذا العقار.',
    'A deposit above {max}% leaves no loan to work out.': 'إذا تجاوزت الدفعة الأولى {max}٪ فلن يبقى تمويل يمكن حسابه.',
    'Enter a rate between {min}% and {max}%.': 'أدخل نسبة بين {min}٪ و{max}٪.', 'Check the figures above.': 'يرجى مراجعة الأرقام أعلاه.',
    'An estimate only, not an offer. Fees such as the Land Department\'s 4% transfer fee are not included, and your bank sets the real rate.': 'هذا تقدير فقط وليس عرضًا. لا يشمل الرسوم، مثل رسوم نقل الملكية لدى دائرة الأراضي والأملاك البالغة 4٪، ويحدد البنك النسبة الفعلية.',
    'Get pre-approved': 'احصل على موافقة مبدئية',
    'Tell us a little about yourself and our mortgage partner will call you about a pre-approval before you make an offer.': 'أخبرنا قليلًا عن نفسك وسيتصل بك شريكنا للتمويل العقاري بشأن الموافقة المبدئية قبل أن تقدّم عرضك.',
    // Forms
    Name: 'الاسم', 'Phone or WhatsApp': 'الهاتف أو واتساب', Email: 'البريد الإلكتروني', Message: 'رسالتك', 'Leave this empty': 'اترك هذا الحقل فارغًا',
    'A phone number with country code, like +971 50 123 4567': 'رقم هاتف مع رمز الدولة، مثل ‎+971 50 123 4567',
    'What are you looking for?': 'ما الذي تبحث عنه؟', 'Send enquiry': 'إرسال الاستفسار', 'Privacy notice': 'إشعار الخصوصية',
    'We only use your details to reply to you.': 'نستخدم بياناتك للرد عليك فقط.', 'We only use your details to send the brochure and follow up.': 'نستخدم بياناتك لإرسال الكتيّب ومتابعة طلبك فقط.',
    'We only use your details to arrange the valuation. It’s free and there’s no obligation.': 'نستخدم بياناتك لترتيب التقييم فقط. الخدمة مجانية ومن دون أي التزام.',
    'Thank you. The right advisor will call you back shortly.': 'شكرًا لك. سيتصل بك المستشار المناسب قريبًا.', 'Thank you. Your brochure is ready, and an advisor will be in touch.': 'شكرًا لك. الكتيّب جاهز، وسيتواصل معك أحد مستشارينا.',
    'Download brochure': 'تنزيل الكتيّب', 'Get the brochure': 'احصل على الكتيّب', 'Preparing…': 'جارٍ التحضير…',
    // Valuation
    'Your property': 'عقارك', Details: 'التفاصيل', 'Your contact': 'بيانات التواصل', Steps: 'الخطوات', 'Please fill in this step first.': 'يرجى إكمال هذه الخطوة أولًا.',
    'Thank you. An advisor who knows the area will call you to arrange the valuation.': 'شكرًا لك. سيتصل بك مستشار يعرف المنطقة لترتيب التقييم.',
    'I want to': 'أرغب في', Sell: 'بيع', 'Rent it out': 'تأجير', Area: 'المنطقة', 'Other or not sure': 'منطقة أخرى أو لست متأكدًا', 'Community or building': 'المجمّع أو المبنى', 'e.g. Marina Gate 1': 'مثال: مارينا جيت 1', 'e.g. 1,250': 'مثال: 1,250',
    Condition: 'حالة العقار', Original: 'كما هو من المطوّر', Upgraded: 'محسّن', 'Fully renovated': 'مجدّد بالكامل', 'It is currently': 'وضعه الحالي', Vacant: 'شاغر', Tenanted: 'مؤجر', 'Lived in by me': 'أسكن فيه',
    'Price you have in mind (AED, optional)': 'السعر الذي تتوقعه (درهم، اختياري)', When: 'متى', 'As soon as possible': 'في أقرب وقت', 'Within 3 months': 'خلال 3 أشهر', 'Within 6 months': 'خلال 6 أشهر', 'Just exploring': 'أستكشف فقط',
    'Anything else (optional)': 'أي تفاصيل أخرى (اختياري)', 'Request valuation': 'اطلب التقييم',
    // Saved homes and cookies
    'We couldn\'t load your saved homes just now. Please try again in a moment.': 'تعذّر تحميل عقاراتك المحفوظة الآن. يرجى المحاولة بعد لحظات.', 'Loading your saved homes…': 'جارٍ تحميل عقاراتك المحفوظة…',
    'You haven\'t saved any homes yet. Tap the heart on any home to keep it here.': 'لم تحفظ أي عقار بعد. اضغط على القلب في أي عقار ليُحفظ هنا.', 'Browse homes for sale': 'تصفّح العقارات المعروضة للبيع', 'Browse rentals': 'تصفّح عقارات الإيجار',
    '{n} saved homes are no longer on the market.': { one: 'أحد العقارات المحفوظة لم يعد معروضًا.', two: 'عقاران محفوظان لم يعودا معروضين.', few: '{n} عقارات محفوظة لم تعد معروضة.', many: '{n} عقارًا محفوظًا لم تعد معروضة.', other: '{n} عقار محفوظ لم تعد معروضة.' },
    'Remove them': { one: 'إزالته', two: 'إزالتهما', other: 'إزالتها' },
    Cookies: 'ملفات تعريف الارتباط', 'Accept all': 'قبول الكل', 'Only necessary': 'الضرورية فقط', 'Cookie settings': 'إعدادات ملفات الارتباط',
    'We use cookies to run this site and, if you agree, to measure our adverts on Meta, TikTok, Google and Snapchat.': 'نستخدم ملفات تعريف الارتباط لتشغيل هذا الموقع، ولقياس إعلاناتنا على ميتا وتيك توك وغوغل وسناب شات إذا وافقت.',
  },

  pages: {
    // Describing a home instead of filtering
    'Describe the home you want': 'صِف العقار الذي تريده', 'Or describe it in your own words': 'أو صِفه بكلماتك', '2 bedrooms near the beach, under 2 million, with a balcony': 'غرفتا نوم قرب الشاطئ، بأقل من 2 مليون، مع شرفة', 'Find homes': 'ابحث',
    'Looking for:': 'تبحث عن:', '{n} homes fit exactly.': { one: 'عقار واحد يطابق طلبك.', two: 'عقاران يطابقان طلبك.', few: '{n} عقارات تطابق طلبك.', many: '{n} عقارًا يطابق طلبك.', other: '{n} عقار يطابق طلبك.' },
    'Nothing fits exactly, so these are the closest.': 'لا يوجد ما يطابق طلبك تمامًا، وهذه أقرب الخيارات.', 'We have nothing close to that on the site at the moment.': 'لا يوجد على الموقع حاليًا ما يقارب ذلك.', 'Change this with filters': 'عدّل البحث بالفلاتر',
    'You didn’t say buy or rent, so we took your budget as a price to buy.': 'لم تذكر الشراء أو الإيجار، فاعتبرنا ميزانيتك سعرًا للشراء.', 'You didn’t say buy or rent, so we took your budget as a year’s rent.': 'لم تذكر الشراء أو الإيجار، فاعتبرنا ميزانيتك إيجارًا لسنة.', 'To rent': 'للإيجار', 'To buy': 'للشراء', 'Show homes to rent': 'اعرض عقارات الإيجار', 'Show homes to buy': 'اعرض عقارات الشراء',
    'Matched automatically against the homes on our site today.': 'تمت المطابقة آليًا مع العقارات المعروضة على موقعنا اليوم.', 'We couldn’t tell what to look for. Try an area, a budget or a number of bedrooms.': 'لم نتمكن من فهم المطلوب. جرّب ذكر منطقة أو ميزانية أو عدد غرف النوم.',
    'That was a lot of searches at once. Please wait a minute and try again.': 'أجريت عمليات بحث كثيرة في وقت قصير. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.', 'We couldn’t search just now. Please use the filters instead.': 'تعذّر البحث الآن. يرجى استخدام الفلاتر.',
    // Header, footer and menus
    Home: 'الرئيسية', Buy: 'شراء', Rent: 'إيجار', Areas: 'المناطق', Team: 'الفريق', About: 'من نحن', Contact: 'اتصل بنا', Menu: 'القائمة', Main: 'القائمة الرئيسية', '{name} home': '{name}: الصفحة الرئيسية', 'Skip to content': 'انتقل إلى المحتوى',
    'Get a Valuation': 'احصل على تقييم', Explore: 'استكشف', 'Properties for sale': 'عقارات للبيع', 'Properties for rent': 'عقارات للإيجار', 'Off-plan projects': 'مشاريع على الخارطة', 'Sell or let with us': 'بِع أو أجّر معنا', Guides: 'الأدلة', 'Guides.': 'الأدلة',
    'Popular searches': 'عمليات بحث شائعة', 'Apartments for sale in {area}': 'شقق للبيع في {area}', WhatsApp: 'واتساب', 'Chat on WhatsApp': 'تواصل عبر واتساب', 'RERA ORN': 'رقم تسجيل المكتب لدى ريرا', Privacy: 'الخصوصية', Terms: 'الشروط', Sitemap: 'خريطة الموقع', 'Real estate': 'عقارات',
    // Homepage
    'Dubai real estate': 'عقارات دبي', Dubai: 'دبي', Start: 'ابدأ', Featured: 'عقارات مميزة', 'View all properties': 'عرض جميع العقارات', 'Why {name}': 'لماذا {name}', 'Why us': 'لماذا نحن', 'About us': 'من نحن', 'How we work': 'كيف نعمل',
    'All projects': 'جميع المشاريع', 'Handover {when}': 'التسليم {when}', 'Area guides': 'أدلة المناطق', 'All areas': 'جميع المناطق', Clients: 'عملاؤنا', 'Speak to an Advisor': 'تحدث إلى مستشار', 'Speak to an advisor': 'تحدث إلى مستشار',
    'Find a property': 'ابحث عن عقار', 'Looking to': 'أرغب في', 'Community, building or keyword': 'المجمّع أو المبنى أو كلمة البحث', 'Any type': 'كل الأنواع', Search: 'بحث',
    // Search pages
    '{homes} in {place}': '{homes} في {place}', '{what} for Sale': '{what} للبيع', '{what} for Rent': '{what} للإيجار', 'Off-Plan {what}': '{what} على الخارطة', Properties: 'عقارات',
    '{homes}, checked and listed by our advisors. Prices, photos, floor plans and maps.': '{homes}، راجعها وأدرجها مستشارونا. الأسعار والصور ومخططات الطوابق والخرائط.',
    Breadcrumb: 'مسار الصفحة', 'Buy, rent or off-plan': 'شراء أو إيجار أو على الخارطة', 'Filters in use': 'الفلاتر المستخدمة', 'Remove filter: {filter}': 'إزالة الفلتر: {filter}',
    properties: { zero: 'عقار', one: 'عقار', two: 'عقار', few: 'عقارات', many: 'عقارًا', other: 'عقار' },
    View: 'طريقة العرض', List: 'قائمة', 'Map of {place}': 'خريطة {place}', Pages: 'الصفحات', Previous: 'السابق', 'Page {page} of {pages}': 'الصفحة {page} من {pages}',
    'Nothing matches yet': 'لا توجد نتائج مطابقة حاليًا', 'Try a wider area or a different budget. Or tell us what you need and we’ll call you when it comes up.': 'جرّب منطقة أوسع أو ميزانية مختلفة، أو أخبرنا بما تحتاجه وسنتصل بك عند توفره.',
    'About {place}': 'عن {place}', '{area} is one of the communities our advisors cover every day.': '{area} من المناطق التي يغطيها مستشارونا يوميًا.', 'Our advisors cover Dubai’s main communities every day.': 'يغطي مستشارونا أهم مناطق دبي يوميًا.',
    'Every rental here is checked before it goes live, with its permit shown on the page.': 'نراجع كل عقار للإيجار قبل نشره، ويظهر رقم تصريحه في الصفحة.', 'Every listing here is checked before it goes live, with its permit shown on the page.': 'نراجع كل عقار قبل نشره، ويظهر رقم تصريحه في الصفحة.',
    'For new launches, ask us for the payment plan and the developer’s track record before you commit.': 'في المشاريع الجديدة، اسألنا عن خطة السداد وسجل المطوّر قبل أن تلتزم.', 'Ask us for recent prices in the building before you make an offer.': 'اسألنا عن أحدث الأسعار في المبنى قبل أن تقدّم عرضك.',
    'Read the {area} area guide': 'اقرأ دليل منطقة {area}', 'Popular communities': 'مناطق شائعة', 'Property types': 'أنواع العقارات',
    // A home's page
    '360° tour': 'جولة 360°', 'Mortgage from {price} a month': 'تمويل من {price} شهريًا', Size: 'المساحة', Type: 'النوع', Status: 'الحالة', Developer: 'المطوّر', Handover: 'التسليم', Reference: 'الرقم المرجعي', 'About this home': 'عن هذا العقار', 'Features and amenities': 'المزايا والمرافق',
    Video: 'فيديو', 'Floor plans': 'مخططات الطوابق', Here: 'هنا', 'Map showing {place}': 'خريطة تُظهر {place}', 'The pin shows the centre of {area}; ask us for the exact location.': 'تشير العلامة إلى وسط {area}. اسألنا عن الموقع الدقيق.',
    'Prices nearby': 'الأسعار في المنطقة', 'Typical rent for similar homes': 'الإيجار المعتاد لعقارات مشابهة', 'Estimated rent': 'الإيجار التقديري', 'a year; similar homes ask AED {low} to {high} ({n} live rentals)': 'سنويًا. تُعرض عقارات مشابهة من {low} إلى {high} درهم (عدد العقارات المعروضة: {n})',
    'Gross rental yield': 'العائد الإيجاري الإجمالي', 'a year, before service charges and other costs': 'سنويًا، قبل رسوم الخدمات والتكاليف الأخرى', 'Asking price per sq ft': 'سعر القدم المربعة المطلوب',
    '{percent}% above the {average} average of {n} {homes} in {area}': 'أعلى بنسبة {percent}٪ من المتوسط البالغ {average} ({homes} في {area}، العدد: {n})', '{percent}% below the {average} average of {n} {homes} in {area}': 'أقل بنسبة {percent}٪ من المتوسط البالغ {average} ({homes} في {area}، العدد: {n})',
    'the same as the {average} average of {n} {homes} in {area}': 'مساوٍ للمتوسط البالغ {average} ({homes} في {area}، العدد: {n})',
    'Worked out from homes we have on the market in {area} with the same type and bedrooms. These are asking prices, not registered sale or rent prices.': 'محسوبة من العقارات المعروضة لدينا في {area} من النوع نفسه وبعدد غرف النوم نفسه. هذه أسعار مطلوبة وليست أسعار بيع أو إيجار مسجّلة.',
    'Worked out from homes we have on the market in {area} with the same type. These are asking prices, not registered sale or rent prices.': 'محسوبة من العقارات المعروضة لدينا في {area} من النوع نفسه. هذه أسعار مطلوبة وليست أسعار بيع أو إيجار مسجّلة.',
    'Mortgage calculator': 'حاسبة التمويل العقاري', 'Your monthly income and whether you are a UAE resident help us match you with the right lender.': 'دخلك الشهري وما إذا كنت مقيمًا في الإمارات يساعداننا على اختيار جهة التمويل المناسبة لك.', 'Ask about pre-approval': 'استفسر عن الموافقة المبدئية',
    'Advertising permit {number}': 'تصريح الإعلان {number}', 'Check this permit with the Dubai Land Department before you pay a deposit.': 'تحقق من هذا التصريح لدى دائرة الأراضي والأملاك في دبي قبل دفع أي عربون.',
    'Contact the advisor': 'تواصل مع المستشار', Call: 'اتصال', 'When would you like to view it?': 'متى ترغب في المعاينة؟', 'Request a viewing': 'اطلب معاينة', 'Contact about this home': 'تواصل بشأن هذا العقار', 'Book a viewing': 'احجز معاينة',
    'Similar homes': 'عقارات مشابهة', 'More in {area}': 'المزيد في {area}', 'View all': 'عرض الكل', ', ': '، ',
    'This text is only available in English for now.': 'هذا النص متوفر بالإنجليزية فقط حاليًا.', 'Translated automatically. A person has not checked it yet.': 'تُرجم هذا النص آليًا ولم يراجعه شخص بعد.',
    // Projects
    'Off-Plan Projects in Dubai': 'مشاريع على الخارطة في دبي', 'New launches in Dubai with the payment plan, unit types, handover date and developer set out, and the brochure to download.': 'مشاريع جديدة في دبي مع خطة السداد وأنواع الوحدات وموعد التسليم والمطوّر، وكتيّب للتنزيل.',
    'New launches, explained': 'المشاريع الجديدة بوضوح', 'Each project with its payment plan, unit types, handover date and developer set out, and the brochure to download.': 'كل مشروع مع خطة السداد وأنواع الوحدات وموعد التسليم والمطوّر، وكتيّب للتنزيل.',
    '{split} plan': 'خطة سداد {split}', 'New projects are on their way.': 'مشاريع جديدة في الطريق.', 'Ask us about launches': 'اسألنا عن المشاريع القادمة', 'Available now': 'متاح الآن', 'Off-plan homes': 'عقارات على الخارطة',
    '{title}: Off-Plan Project': '{title}: مشروع على الخارطة', '{title} by {developer}': '{title} من {developer}', '{title}: payment plan, unit types and brochure.': '{title}: خطة السداد وأنواع الوحدات والكتيّب.',
    'Starting from': 'يبدأ من', 'Payment plan': 'خطة السداد', 'About the project': 'عن المشروع', 'Unit types': 'أنواع الوحدات', 'Homes for sale now': 'الوحدات المعروضة للبيع الآن', Floor: 'الطابق', Price: 'السعر', '{count} homes in all. Prices are from the developer’s list, last checked on {date}, and can change before you book.': 'إجمالي الوحدات: {count}. الأسعار من قائمة المطور، وآخر مراجعة لها بتاريخ {date}، وقد تتغير قبل الحجز.', 'Starting price': 'السعر ابتداءً من', Gallery: 'معرض الصور', Brochure: 'الكتيّب', 'Register interest': 'سجّل اهتمامك', 'Which unit sizes interest you?': 'ما أحجام الوحدات التي تهمك؟', Questions: 'أسئلة', 'Speak to an off-plan advisor': 'تحدث إلى مستشار مشاريع على الخارطة',
    'On booking': 'عند الحجز', 'Down payment': 'الدفعة الأولى', 'During construction': 'أثناء الإنشاء', 'On handover': 'عند التسليم', 'After handover': 'بعد التسليم', Booking: 'الحجز',
    // Areas
    'Dubai Area Guides': 'أدلة مناطق دبي', 'What it’s like to live in Dubai’s main communities, what it costs, and the homes on the market there now.': 'كيف تبدو الحياة في أهم مناطق دبي، وكم تكلف، والعقارات المعروضة فيها الآن.', 'What it’s like to live there, what it costs, and the homes on the market now.': 'كيف تبدو الحياة هناك، وكم تكلف، والعقارات المعروضة الآن.',
    'All communities': 'جميع المجمّعات', 'Homes by community': 'العقارات حسب المجمّع', Communities: 'المجمّعات', 'Area guide': 'دليل المنطقة', 'Where it is': 'الموقع', 'Homes in {area}': 'عقارات في {area}', 'Thinking about moving here?': 'هل تفكر في الانتقال إلى هنا؟', 'Tell us your budget and when you’d like to move.': 'أخبرنا بميزانيتك وموعد انتقالك.', 'On the market': 'معروض الآن',
    // Team, guides, about, contact
    'Our team': 'فريقنا', 'Meet the advisors': 'تعرّف على مستشارينا', 'Every advisor is registered with RERA and works the areas they know best.': 'جميع مستشارينا مسجّلون لدى مؤسسة التنظيم العقاري ويعملون في المناطق التي يعرفونها جيدًا.', 'Team leader': 'قائد فريق', 'Property consultant': 'مستشار عقاري', 'Talk to {name}': 'تحدث إلى {name}', '{name}’s listings': 'عقارات {name}',
    English: 'الإنجليزية', Arabic: 'العربية', Hindi: 'الهندية', Urdu: 'الأردية', Russian: 'الروسية', French: 'الفرنسية', Chinese: 'الصينية', Mandarin: 'الصينية', Spanish: 'الإسبانية', German: 'الألمانية', Italian: 'الإيطالية', Persian: 'الفارسية', Farsi: 'الفارسية', Turkish: 'التركية', Malayalam: 'الماليالامية', Tagalog: 'التاغالوغية', Portuguese: 'البرتغالية', Punjabi: 'البنجابية', Ukrainian: 'الأوكرانية',
    'Plain answers on buying, renting and investing in Dubai.': 'إجابات واضحة عن الشراء والإيجار والاستثمار في دبي.', 'Our story': 'قصتنا', 'Visit us': 'زرنا', 'Meet the team': 'تعرّف على الفريق', 'What we believe': 'ما نؤمن به', 'Our values': 'قيمنا', 'Questions people ask us': 'أسئلة يطرحها عملاؤنا', Placeholder: 'نص مؤقت',
    'Buying, renting, selling or letting. We’ll put you through to the agent who knows the area.': 'شراء أو إيجار أو بيع أو تأجير. سنصلك بالمستشار الذي يعرف المنطقة.', Phone: 'الهاتف',
    'The homes you saved on this device.': 'العقارات التي حفظتها على هذا الجهاز.', 'Your list': 'قائمتك', 'Saved on this device only. Nothing is shared with us until you enquire.': 'محفوظة على هذا الجهاز فقط. لا يصلنا أي شيء حتى ترسل استفسارًا.',
    'Website terms': 'شروط الموقع', 'Updated {date}': 'آخر تحديث {date}', 'The home may have sold or been let.': 'ربما بيع العقار أو تم تأجيره.', 'See what’s available now': 'شاهد العقارات المتاحة الآن',
    // Selling
    'Get a Property Valuation in Dubai': 'احصل على تقييم لعقارك في دبي', 'Selling or renting out your home in Dubai? Tell us about it and an advisor who knows the area will value it, free and with no obligation.': 'هل تبيع عقارك في دبي أو تؤجره؟ أخبرنا عنه وسيقيّمه مستشار يعرف المنطقة، مجانًا ومن دون التزام.',
    'Sell or let': 'بيع أو تأجير', 'What is your home worth': 'كم يساوي عقارك؟', 'Tell us about it in three short steps. An advisor who knows the area will call to arrange a valuation, free and with no obligation.': 'أخبرنا عنه في ثلاث خطوات قصيرة. سيتصل بك مستشار يعرف المنطقة لترتيب التقييم، مجانًا ومن دون التزام.', 'Your valuation': 'تقييم عقارك', 'Request a valuation': 'اطلب تقييمًا', 'What happens next': 'ماذا يحدث بعد ذلك',
    // What a form says when something is wrong
    'Please tell us your name.': 'يرجى كتابة اسمك.', 'That name is too long.': 'الاسم طويل جدًا.', 'Please leave a phone number or an email so we can reply.': 'يرجى ترك رقم هاتف أو بريد إلكتروني لنتمكن من الرد.',
    'That phone number doesn’t look right. Please include the country code, like +971 50 123 4567.': 'رقم الهاتف غير صحيح. يرجى إضافة رمز الدولة، مثل ‎+971 50 123 4567.', 'That email address doesn’t look right.': 'البريد الإلكتروني غير صحيح.', 'Please keep the message under 3,000 characters.': 'يرجى ألا تتجاوز الرسالة 3,000 حرف.',
    'We’ve had a few messages from you already. Please try again in a minute.': 'وصلتنا منك عدة رسائل. يرجى المحاولة بعد دقيقة.', 'We’ve had a few requests from you already. Please try again in a minute.': 'وصلتنا منك عدة طلبات. يرجى المحاولة بعد دقيقة.', 'Please check your details and try again.': 'يرجى مراجعة بياناتك والمحاولة مرة أخرى.',
    'Something went wrong sending that. Please call us instead.': 'تعذّر الإرسال. يرجى الاتصال بنا مباشرة.', 'Something went wrong. Please call us instead.': 'حدث خطأ. يرجى الاتصال بنا مباشرة.', 'Please choose whether you want to sell or rent it out.': 'يرجى اختيار البيع أو التأجير.', 'Please choose the type of property.': 'يرجى اختيار نوع العقار.', 'Please tell us the community or building.': 'يرجى كتابة اسم المجمّع أو المبنى.',
    'Please check the number of bedrooms.': 'يرجى مراجعة عدد غرف النوم.', 'Please give the size as a whole number of square feet.': 'يرجى كتابة المساحة رقمًا صحيحًا بالقدم المربعة.', 'Please check the price you have in mind.': 'يرجى مراجعة السعر الذي تتوقعه.', 'That project couldn’t be found.': 'تعذّر العثور على هذا المشروع.', 'The brochure for this project isn’t available yet. Please call us.': 'كتيّب هذا المشروع غير متوفر بعد. يرجى الاتصال بنا.',
    // Common amenities (as they are written on listings)
    'Infinity pool': 'مسبح لا متناهٍ', 'Kids’ play area': 'منطقة لعب للأطفال', 'Canal walk': 'ممشى القناة', 'In eight instalments': 'على ثماني دفعات', Quarterly: 'ربع سنوي',
    Balcony: 'شرفة', 'Shared pool': 'مسبح مشترك', 'Private pool': 'مسبح خاص', Pool: 'مسبح', 'Swimming pool': 'مسبح', Gym: 'صالة رياضية', 'Shared gym': 'صالة رياضية مشتركة', Parking: 'موقف سيارات', 'Covered parking': 'موقف سيارات مغطى', Security: 'أمن', Concierge: 'خدمة الكونسيرج', 'Built-in wardrobes': 'خزائن مدمجة', 'Maids room': 'غرفة خادمة', 'Maid’s room': 'غرفة خادمة', 'Maid\'s room': 'غرفة خادمة', 'Study room': 'غرفة مكتب', Study: 'غرفة مكتب', Garden: 'حديقة', 'Private garden': 'حديقة خاصة', 'Sea view': 'إطلالة على البحر', 'Marina view': 'إطلالة على المارينا', 'City view': 'إطلالة على المدينة', 'Burj Khalifa view': 'إطلالة على برج خليفة', 'Pets allowed': 'يُسمح بالحيوانات الأليفة', 'Kids play area': 'منطقة لعب للأطفال', 'Children’s play area': 'منطقة لعب للأطفال', 'Beach access': 'وصول إلى الشاطئ', 'Central A/C': 'تكييف مركزي', 'Smart home': 'منزل ذكي', Sauna: 'ساونا', Spa: 'سبا', 'BBQ area': 'منطقة شواء', Park: 'حديقة عامة', 'Running track': 'مضمار جري', 'Co-working space': 'مساحة عمل مشتركة', Lobby: 'بهو', 'Kitchen appliances': 'أجهزة مطبخ', 'High floor': 'طابق مرتفع', 'Vacant on transfer': 'شاغر عند نقل الملكية',
    // Headline copy: "Advisory" wording
    'Submit your brief': 'أخبرنا بطلبك', 'What would you like to do': 'ما الذي ترغب فيه؟', 'Tell us what you need and we’ll shortlist the homes worth seeing.': 'أخبرنا بما تحتاجه وسنختار لك العقارات التي تستحق المعاينة.', 'Get a valuation and a plan to sell at the right price.': 'احصل على تقييم وخطة للبيع بالسعر المناسب.', 'Homes to rent across Dubai, viewed and negotiated for you.': 'عقارات للإيجار في أنحاء دبي، نعاينها ونتفاوض عليها نيابة عنك.', 'New launches with payment plans, explained line by line.': 'مشاريع جديدة بخطط سداد نشرحها بندًا بندًا.',
    'Selected homes': 'عقارات مختارة', 'Advice first': 'النصيحة أولًا', 'Honest advice': 'نصيحة صادقة', 'We say what a home is worth and whether it suits you, even when that means waiting.': 'نقول لك كم يساوي العقار وهل يناسبك، حتى لو كان الأفضل أن تنتظر.', 'We tell you what a home is worth and whether it suits you.': 'نقول لك كم يساوي العقار وهل يناسبك.', 'Client first': 'العميل أولًا', 'Your goals set the plan, not our listings.': 'أهدافك هي التي تحدد الخطة، لا العقارات التي لدينا.', 'Full transparency': 'شفافية كاملة', 'Prices, fees and every step written down before you commit.': 'الأسعار والرسوم وكل خطوة مكتوبة قبل أن تلتزم.', 'Selective by design': 'ننتقي بعناية', 'Fewer homes, each one checked, so your time goes to the right ones.': 'عقارات أقل، راجعنا كل واحد منها، حتى تصرف وقتك على ما يناسبك.', 'Fewer homes, each one checked.': 'عقارات أقل، راجعنا كل واحد منها.',
    'From first call to keys': 'من أول اتصال حتى استلام المفاتيح', Consult: 'الاستشارة', 'We listen first: your budget, timing and what the move is for.': 'نستمع أولًا: ميزانيتك وتوقيتك والغرض من الانتقال.', Strategy: 'الخطة', 'A clear plan: the right areas, the right price, the right moment.': 'خطة واضحة: المناطق المناسبة والسعر المناسب والوقت المناسب.', '(headline) Close': 'إتمام الصفقة', 'Offer, paperwork and transfer, handled through to registration with the Dubai Land Department.': 'العرض والمعاملات ونقل الملكية، حتى التسجيل لدى دائرة الأراضي والأملاك في دبي.',
    'We call you, ask about the home and your plans, and arrange a visit.': 'نتصل بك ونسأل عن العقار وخططك، ونرتب زيارة.', 'A price based on recent sales and live listings nearby, and a plan to market it.': 'سعر مبني على المبيعات الحديثة والعقارات المعروضة في المنطقة، وخطة لتسويقه.', 'Viewings, offers and paperwork, handled through to transfer at the Dubai Land Department.': 'المعاينات والعروض والمعاملات، حتى نقل الملكية لدى دائرة الأراضي والأملاك في دبي.',
    'New launches': 'مشاريع جديدة', 'Know where you’re moving': 'اعرف المنطقة التي تنتقل إليها', 'In their words': 'بكلماتهم', 'Ready to make the right move?': 'هل أنت مستعد للخطوة المناسبة؟', 'This page has moved on': 'هذه الصفحة لم تعد متاحة',
    // Headline copy: "Plain" wording
    'Start here': 'ابدأ من هنا', 'How can we help?': 'كيف يمكننا مساعدتك؟', 'Browse homes for sale, or tell us your budget and we’ll send a short list.': 'تصفّح العقارات المعروضة للبيع، أو أخبرنا بميزانيتك وسنرسل لك قائمة مختصرة.', 'Find out what your home could sell for, and what it takes to sell it.': 'اعرف السعر الذي قد يباع به عقارك وما يلزم لبيعه.', 'Homes to rent across the city, with the full cost shown up front.': 'عقارات للإيجار في أنحاء المدينة، مع عرض التكلفة الكاملة مسبقًا.', 'New projects with prices, handover dates and payment plans side by side.': 'مشاريع جديدة مع الأسعار ومواعيد التسليم وخطط السداد جنبًا إلى جنب.',
    'Homes on the market now': 'عقارات معروضة الآن', 'What you can expect from us': 'ما يمكنك أن تتوقعه منا', 'Prices you can check': 'أسعار يمكنك التحقق منها', 'Every home shows its price, size, permit number and the date it was last updated.': 'يعرض كل عقار سعره ومساحته ورقم تصريحه وتاريخ آخر تحديث.', 'Every home shows its price, size and permit number.': 'يعرض كل عقار سعره ومساحته ورقم تصريحه.', 'One person to call': 'شخص واحد تتصل به', 'The agent who knows the area handles your search from the first message to the handover.': 'يتولى المستشار الذي يعرف المنطقة بحثك من أول رسالة حتى التسليم.', 'The agent who knows the area stays with you throughout.': 'يبقى معك المستشار الذي يعرف المنطقة حتى النهاية.', 'No surprises on cost': 'لا مفاجآت في التكلفة', 'Fees, deposits and service charges are listed before you make an offer.': 'نوضح الرسوم والتأمين ورسوم الخدمات قبل أن تقدّم عرضك.', 'Fees and charges are listed before you make an offer.': 'نوضح الرسوم والتكاليف قبل أن تقدّم عرضك.', 'Answers in your language': 'إجابات بلغتك', 'Our team speaks the languages our clients do, so nothing is lost on the way.': 'يتحدث فريقنا لغات عملائنا، فلا يضيع شيء من المعنى.', 'Our team speaks the languages our clients do.': 'يتحدث فريقنا لغات عملائنا.',
    'How it works': 'خطوات العمل', 'Tell us what you need': 'أخبرنا بما تحتاجه', 'Budget, area, number of rooms and when you want to move.': 'الميزانية والمنطقة وعدد الغرف وموعد الانتقال.', 'See the homes that fit': 'عاين العقارات المناسبة', 'We line up viewings and tell you what we know about each building.': 'نرتب المعاينات ونخبرك بما نعرفه عن كل مبنى.', 'Agree and move in': 'اتفق وانتقل', 'We handle the offer, the paperwork and the transfer with you.': 'نتولى معك العرض والمعاملات ونقل الملكية.',
    'We visit': 'نزور العقار', 'An agent sees your home and asks about your plans and timing.': 'يعاين مستشار عقارك ويسألك عن خططك وتوقيتك.', 'You get a price': 'تحصل على سعر', 'A figure based on homes nearby, with the reasons behind it.': 'سعر مبني على عقارات قريبة، مع أسبابه.', 'We sell or let it': 'نبيعه أو نؤجره', 'Photos, viewings, offers and paperwork until the transfer is done.': 'الصور والمعاينات والعروض والمعاملات حتى يتم نقل الملكية.',
    'New projects': 'مشاريع جديدة', 'Get to know the areas': 'تعرّف على المناطق', 'What clients say': 'ماذا يقول عملاؤنا', 'Thinking about a move?': 'هل تفكر في الانتقال؟', 'We can’t find that page': 'تعذّر العثور على هذه الصفحة',
  },
};
