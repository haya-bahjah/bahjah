import type { TriviaQuestion } from '../games/trivia/questionBank';

// Al Muhaidib Group's own Trivia category, for the private event at
// bahjah.com/almuhaidib (January 14, 2027). Transcribed from the client's
// "Al_Muhaidib_Group_Bilingual_Trivia_30_Questions.xlsx": the question sheet's
// Arabic and English text, and correctIndex from its answer key (A=0 ... D=3).
//
// These are the only questions an Almuhaidib Trivia room plays (see
// EventGame.triviaBank in registry.ts). A game is the usual 10 of them, the
// host's least recently played first, so three games in a row cover all 30.
// The choices are reshuffled for every game (the sheet has most answers on A).
export const ALMUHAIDIB_CATEGORY = { en: 'Al Muhaidib Group', ar: 'مجموعة المهيدب' };

type EventQuestion = Omit<TriviaQuestion, 'category' | 'categoryAr'>;

const QUESTIONS: EventQuestion[] = [
  {
    id: 'almuhaidib-01',
    prompt: "When was Al Muhaidib Group established?",
    promptAr: "متى تأسست مجموعة المهيدب؟",
    choices: ["1940", "1943", "1950", "1960"],
    choicesAr: ["١٩٤٠", "١٩٤٣", "١٩٥٠", "١٩٦٠"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-02',
    prompt: "Who founded Al Muhaidib Group?",
    promptAr: "من مؤسس مجموعة المهيدب؟",
    choices: ["Sulaiman Al Muhaidib", "Abdulkadir Al Muhaidib", "Emad Al Muhaidib", "Essam Al Muhaidib"],
    choicesAr: ["سليمان المهيدب", "عبدالقادر المهيدب", "عماد المهيدب", "عصام المهيدب"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-03',
    prompt: "In which city did Abdulkadir Al Muhaidib begin his business journey in 1940?",
    promptAr: "في أي مدينة بدأ عبدالقادر المهيدب رحلته التجارية عام ١٩٤٠؟",
    choices: ["Riyadh", "Basra", "Al Zubair", "Dammam"],
    choicesAr: ["الرياض", "البصرة", "الزبير", "الدمام"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-04',
    prompt: "What type of store did the founder start in 1940?",
    promptAr: "ما نوع المتجر الذي بدأ به المؤسس عام ١٩٤٠؟",
    choices: ["General supplies store", "Clothing store", "Furniture store", "Electronics store"],
    choicesAr: ["متجر مستلزمات عامة", "متجر ملابس", "متجر أثاث", "متجر أدوات كهربائية"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-05',
    prompt: "What business did the founder's store transition into in 1943?",
    promptAr: "إلى أي نشاط تحوّل متجر المؤسس عام ١٩٤٣؟",
    choices: ["Automotive trading", "Food trading", "Real estate", "Contracting"],
    choicesAr: ["تجارة السيارات", "تجارة الأغذية", "العقارات", "المقاولات"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-06',
    prompt: "What saying was the founder known for sharing with his sons?",
    promptAr: "ما العبارة التي اشتهر المؤسس بترديدها لأبنائه؟",
    choices: ["Time is money", "Fortune favours the discreet", "Fortune is distributed before dawn", "Unity is strength"],
    choicesAr: ["الوقت من ذهب", "الرزق يحب الخفية", "الأرزاق توزع قبل الفجر", "الاتحاد قوة"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-07',
    prompt: "In what year did the Group shift into an active investment company, according to its official story?",
    promptAr: "في أي عام تحولت المجموعة إلى شركة استثمارية نشطة وفقاً لقصتها الرسمية؟",
    choices: ["1980", "1990", "2000", "2010"],
    choicesAr: ["١٩٨٠", "١٩٩٠", "٢٠٠٠", "٢٠١٠"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-08',
    prompt: "Where is Al Muhaidib Group headquartered?",
    promptAr: "أين يقع المقر الرئيسي لمجموعة المهيدب؟",
    choices: ["Riyadh", "Dammam", "Jeddah", "Khobar"],
    choicesAr: ["الرياض", "الدمام", "جدة", "الخبر"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-09',
    prompt: "In which two Saudi cities does the Group have offices in addition to its headquarters?",
    promptAr: "في أي مدينتين توجد للمجموعة مكاتب داخل المملكة إلى جانب مقرها الرئيسي؟",
    choices: ["Riyadh and Jeddah", "Makkah and Madinah", "Abha and Tabuk", "Jubail and Yanbu"],
    choicesAr: ["الرياض وجدة", "مكة والمدينة", "أبها وتبوك", "الجبيل وينبع"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-10',
    prompt: "How does the Group describe its ownership?",
    promptAr: "كيف تصف المجموعة هيكل ملكيتها؟",
    choices: ["Fully government-owned", "Wholly Saudi-owned", "Internationally listed", "Foreign-owned"],
    choicesAr: ["مملوكة بالكامل للحكومة", "مملوكة سعودياً بالكامل", "شركة مدرجة دولياً", "مملوكة لشركة أجنبية"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-11',
    prompt: "How many primary investment sectors does the Group focus on?",
    promptAr: "كم عدد القطاعات الاستثمارية الرئيسية التي تركز عليها المجموعة؟",
    choices: ["Two", "Three", "Four", "Five"],
    choicesAr: ["قطاعان", "ثلاثة", "أربعة", "خمسة"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-12',
    prompt: "Which of the following is one of the Group's primary investment sectors?",
    promptAr: "أي من التالي يُعد أحد القطاعات الاستثمارية الرئيسية للمجموعة؟",
    choices: ["Aerospace", "Food & Consumer", "Film production", "Air transport"],
    choicesAr: ["الفضاء", "الأغذية والمواد الاستهلاكية", "صناعة الأفلام", "النقل الجوي"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-13',
    prompt: "Which set correctly lists the Group's four primary investment sectors?",
    promptAr: "أي مجموعة تضم القطاعات الاستثمارية الرئيسية الأربعة للمجموعة؟",
    choices: ["Food & Consumer, Industrial & Infrastructure, Real Estate, Financial Investments", "Food & Consumer, Healthcare, Real Estate, Telecoms", "Industrial & Infrastructure, Retail, Tourism, Financial Investments", "Food & Consumer, Industrial & Infrastructure, Education, Media"],
    choicesAr: ["الأغذية، الصناعة والبنية التحتية، العقارات، الاستثمارات المالية", "الأغذية، الصحة، العقارات، الاتصالات", "الصناعة والبنية التحتية، التجزئة، السياحة، الاستثمارات المالية", "الأغذية، الصناعة والبنية التحتية، التعليم، الإعلام"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-14',
    prompt: "Which of the following falls under Industrial & Infrastructure?",
    promptAr: "أي المجالات التالية يندرج ضمن قطاع الصناعة والبنية التحتية؟",
    choices: ["Construction materials and energy", "Hotels and tourism resorts", "Schools and training centres", "Television and media production"],
    choicesAr: ["مواد البناء والطاقة", "الفنادق والمنتجعات السياحية", "المدارس ومراكز التدريب", "الإنتاج التلفزيوني والإعلامي"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-15',
    prompt: "What types of projects does the Group's real estate sector develop?",
    promptAr: "ما أنواع المشاريع التي يطورها قطاع العقارات في المجموعة؟",
    choices: ["Residential and commercial only", "Commercial and industrial", "Residential, commercial and mixed-use", "Industrial and logistics"],
    choicesAr: ["سكنية وتجارية فقط", "تجارية وصناعية", "سكنية وتجارية ومتعددة الاستخدامات", "صناعية ولوجستية"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-16',
    prompt: "Which areas are included in the Group's financial investments, according to its website?",
    promptAr: "ما المجالات التي تشملها استثمارات المجموعة المالية وفقاً لموقعها؟",
    choices: ["Private and public companies and investment funds", "Government bonds and bank deposits only", "Gold, silver and other precious metals", "Residential property and land only"],
    choicesAr: ["شركات خاصة وعامة وصناديق استثمارية", "السندات الحكومية والودائع البنكية فقط", "الذهب والفضة والمعادن الثمينة", "العقارات السكنية والأراضي فقط"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-17',
    prompt: "Across how many continents do the Group's investments extend, according to its website?",
    promptAr: "إلى كم قارة تمتد استثمارات المجموعة وفقاً لموقعها؟",
    choices: ["Two", "Three", "Four", "Six"],
    choicesAr: ["قارتان", "ثلاث قارات", "أربع قارات", "ست قارات"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-18',
    prompt: "In how many countries does the Group say it has investments or a presence?",
    promptAr: "في كم دولة تقول المجموعة إن لديها استثمارات أو حضوراً؟",
    choices: ["10 countries", "15 countries", "25 countries", "40 countries"],
    choicesAr: ["١٠ دول", "١٥ دولة", "٢٥ دولة", "٤٠ دولة"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-19',
    prompt: "Which emerging sector in Saudi Arabia has the Group said it is exploring opportunities in?",
    promptAr: "أي قطاع ناشئ في المملكة ذكرت المجموعة أنها تستكشف فرصاً فيه؟",
    choices: ["Entertainment", "Shipbuilding", "Commercial aviation", "Luxury fashion"],
    choicesAr: ["الترفيه", "صناعة السفن", "الطيران التجاري", "الأزياء الفاخرة"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-20',
    prompt: "How many core values does the Group identify?",
    promptAr: "كم عدد القيم الأساسية المعلنة للمجموعة؟",
    choices: ["Four", "Five", "Six", "Eight"],
    choicesAr: ["أربع", "خمس", "ست", "ثماني"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-21',
    prompt: "Which of the following is one of the Group's core values?",
    promptAr: "أي من التالي إحدى القيم الأساسية للمجموعة؟",
    choices: ["Integrity", "Speed", "Absolute secrecy", "Internal competition"],
    choicesAr: ["النزاهة", "السرعة", "السرية المطلقة", "المنافسة الداخلية"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-22',
    prompt: "Which of the following is not among the Group's six core values?",
    promptAr: "أي من التالي ليس ضمن القيم الأساسية الست للمجموعة؟",
    choices: ["Innovation", "Diversity", "Leadership", "Speed"],
    choicesAr: ["الابتكار", "التنوع", "القيادة", "السرعة"],
    correctIndex: 3,
  },
  {
    id: 'almuhaidib-23',
    prompt: "Which value reflects working together as one team towards a shared vision?",
    promptAr: "ما القيمة التي تعكس العمل معاً كفريق لتحقيق رؤية مشتركة؟",
    choices: ["Unity", "Diversity", "Innovation", "Entrepreneurship"],
    choicesAr: ["الوحدة", "التنوع", "الابتكار", "ريادة الأعمال"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-24',
    prompt: "Which value encourages employees to think like business owners and persevere through challenges?",
    promptAr: "أي قيمة تشجع الموظفين على التفكير كأصحاب أعمال والمثابرة لتجاوز التحديات؟",
    choices: ["Integrity", "Entrepreneurship", "Unity", "Diversity"],
    choicesAr: ["النزاهة", "ريادة الأعمال", "الوحدة", "التنوع"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-25',
    prompt: "What does the Group describe as the foundation for evolving and delivering solutions that respond to change?",
    promptAr: "ما الذي تصفه المجموعة بأنه أساس التطور وتقديم حلول تستجيب للتغيير؟",
    choices: ["Innovation", "Geographic expansion", "Imitation", "Centralisation"],
    choicesAr: ["الابتكار", "التوسع الجغرافي", "التقليد", "المركزية"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-26',
    prompt: "What is Al Muhaidib Group's stated vision?",
    promptAr: "ما الرؤية المعلنة لمجموعة المهيدب؟",
    choices: ["To become the region's largest food and retail company, serving every home", "To become an innovative, world-class investment company, a reliable partner and an employer of choice", "To lead the Kingdom's industrial sector as its foremost local manufacturer", "To become a holding company focused entirely on the domestic market"],
    choicesAr: ["أن تصبح أكبر شركة أغذية وتجزئة في المنطقة تخدم كل بيت", "أن تصبح شركة استثمارية مبتكرة عالمية المستوى وشريكاً موثوقاً وجهة عمل مفضلة", "أن تقود القطاع الصناعي في المملكة بصفتها أول مصنّع محلي", "أن تصبح شركة قابضة تركز بالكامل على السوق المحلي"],
    correctIndex: 1,
  },
  {
    id: 'almuhaidib-27',
    prompt: "What does the Group's mission seek to achieve while maintaining integrity and ethics?",
    promptAr: "ما الذي تسعى رسالة المجموعة إلى تحقيقه مع المحافظة على النزاهة والأخلاقيات؟",
    choices: ["High growth, profitability and continuous development", "Steady growth through a single core sector", "Lower costs by reducing investments", "Rapid expansion without long-term partnerships"],
    choicesAr: ["النمو المرتفع والربحية والتطوير المستمر", "نمو ثابت عبر قطاع أساسي واحد", "خفض التكاليف بتقليص الاستثمارات", "توسع سريع دون شراكات طويلة الأمد"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-28',
    prompt: "What is the name of the Group's charitable and social arm?",
    promptAr: "ما اسم الذراع الخيري والاجتماعي للمجموعة؟",
    choices: ["Abdulkadir Al Muhaidib Social Foundation", "Abdulkadir Al Muhaidib Charitable Society", "Al Muhaidib Community Endowment", "Abdulkadir Al Muhaidib Development Fund"],
    choicesAr: ["مؤسسة عبدالقادر المهيدب لخدمة المجتمع", "جمعية عبدالقادر المهيدب الخيرية", "وقف المهيدب المجتمعي", "صندوق عبدالقادر المهيدب للتنمية"],
    correctIndex: 0,
  },
  {
    id: 'almuhaidib-29',
    prompt: "In what year was Abdulkadir Al Muhaidib Social Foundation established?",
    promptAr: "في أي عام تأسست مؤسسة عبدالقادر المهيدب لخدمة المجتمع؟",
    choices: ["2000", "2008", "2014", "2020"],
    choicesAr: ["٢٠٠٠", "٢٠٠٨", "٢٠١٤", "٢٠٢٠"],
    correctIndex: 2,
  },
  {
    id: 'almuhaidib-30',
    prompt: "What is one focus area of Abdulkadir Al Muhaidib Social Foundation?",
    promptAr: "ما أحد مجالات تركيز مؤسسة عبدالقادر المهيدب لخدمة المجتمع؟",
    choices: ["Early childhood development and supporting children with disabilities", "Funding professional sports clubs and tournaments", "Organising tourism festivals and seasonal events", "Sponsoring motorsport and racing teams"],
    choicesAr: ["تنمية الطفولة المبكرة ودعم الأطفال ذوي الإعاقة", "تمويل الأندية والبطولات الرياضية المحترفة", "تنظيم المهرجانات السياحية والفعاليات الموسمية", "رعاية فرق سباقات السيارات"],
    correctIndex: 0,
  },
];

// The 30 questions as three games of 10. Some questions give another's
// answer away -- Q5's "in 1943" answers Q1, Q13 lists the four sectors Q11
// asks to count, Q22 says "six core values" (Q20), Q3 and Q29-30 name the
// founder (Q2) and Q29-30 the foundation (Q28) -- so each such pair is split
// across games. A room plays the game it has seen least of, in turn.
const deck = (...n: number[]) => n.map((k) => `almuhaidib-${String(k).padStart(2, '0')}`);
export const ALMUHAIDIB_DECKS: string[][] = [
  deck(1, 2, 6, 7, 8, 9, 10, 11, 20, 28),
  deck(3, 4, 5, 12, 13, 14, 15, 22, 29, 30),
  deck(16, 17, 18, 19, 21, 23, 24, 25, 26, 27),
];

export const ALMUHAIDIB_TRIVIA: TriviaQuestion[] = QUESTIONS.map((q) => ({
  ...q,
  category: ALMUHAIDIB_CATEGORY.en,
  categoryAr: ALMUHAIDIB_CATEGORY.ar,
}));
