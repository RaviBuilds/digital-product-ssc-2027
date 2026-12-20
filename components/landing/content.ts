/** Verified product facts for the SSC 2027 Study Planner v1.3 (Marathi Medium + Semi-English Medium bundle). Presentation-only; price and status come from the API. */

export type PathId = "A" | "B" | "C" | "custom";
export type PaceId = "light" | "balanced" | "intensive";

export interface PathText {
  option: string;
  badge: string;
  languages: string;
  codes: string;
  gapPage: string;
  gapSummary: string;
}

export interface PathInfo extends PathText {
  id: PathId;
  printPages: number;
  mr: PathText;
}

export const PATHS: readonly PathInfo[] = [
  {
    id: "A",
    option: "Hindi (Code 15)",
    badge: "Path A",
    languages: "Marathi + Hindi + English",
    codes: "01, 15, 17, 71, 72, 73",
    printPages: 16,
    gapPage: "Page 36",
    gapSummary: "6 gap days after Marathi, 5 gap days before Algebra",
    mr: {
      option: "हिंदी (कोड 15)",
      badge: "मार्ग A",
      languages: "मराठी + हिंदी + इंग्रजी",
      codes: "01, 15, 17, 71, 72, 73",
      gapPage: "पान 36",
      gapSummary: "मराठीनंतर 6 गॅप दिवस, बीजगणितापूर्वी 5 गॅप दिवस",
    },
  },
  {
    id: "B",
    option: "Sanskrit (Code 27)",
    badge: "Path B",
    languages: "Marathi + Sanskrit + English",
    codes: "01, 27, 17, 71, 72, 73",
    printPages: 16,
    gapPage: "Page 37",
    gapSummary: "4 gap days after Marathi, 7 gap days before Algebra",
    mr: {
      option: "संस्कृत (कोड 27)",
      badge: "मार्ग B",
      languages: "मराठी + संस्कृत + इंग्रजी",
      codes: "01, 27, 17, 71, 72, 73",
      gapPage: "पान 37",
      gapSummary: "मराठीनंतर 4 गॅप दिवस, बीजगणितापूर्वी 7 गॅप दिवस",
    },
  },
  {
    id: "C",
    option: "Hindi + Sanskrit Composite (B & D)",
    badge: "Path C",
    languages: "Marathi + Hindi Composite + Sanskrit Composite + English",
    codes: "01, B, D, 17, 71, 72, 73",
    printPages: 16,
    gapPage: "Page 38",
    gapSummary: "6 gap days after Marathi, 3 gap days before Algebra",
    mr: {
      option: "हिंदी + संस्कृत संयुक्त (B आणि D)",
      badge: "मार्ग C",
      languages: "मराठी + हिंदी संयुक्त + संस्कृत संयुक्त + इंग्रजी",
      codes: "01, B, D, 17, 71, 72, 73",
      gapPage: "पान 38",
      gapSummary: "मराठीनंतर 6 गॅप दिवस, बीजगणितापूर्वी 3 गॅप दिवस",
    },
  },
  {
    id: "custom",
    option: "Other / Vocational / Alternative",
    badge: "Custom Path",
    languages: "Any other language combination, vocational replacement or alternative paper",
    codes: "Your own Hall Ticket codes",
    printPages: 17,
    gapPage: "Page 7 blank grids (2 parts)",
    gapSummary: "Blank planning grids you fill from your Hall Ticket, plus a custom Weeks 9–11 template on Page 30",
    mr: {
      option: "इतर / व्यावसायिक / पर्यायी",
      badge: "स्वतःचा मार्ग",
      languages: "इतर कोणतीही भाषा जोडी, व्यावसायिक विषय किंवा पर्यायी पेपर",
      codes: "तुमच्या हॉल तिकिटावरील कोड",
      gapPage: "पान 7 वरील रिकामे तक्ते (2 भाग)",
      gapSummary: "हॉल तिकिटावरून तुम्ही भरायचे रिकामे नियोजन तक्ते, तसेच पान 30 वर आठवडे 9–11 साठी स्वतःचा आराखडा",
    },
  },
];

export interface PaceInfo {
  id: PaceId;
  marathi: string;
  english: string;
  perWeek: number;
  hours: string;
  hoursMr: string;
  total: number;
}

export const PACES: readonly PaceInfo[] = [
  { id: "light", marathi: "कमी वेळ", english: "Light", perWeek: 12, hours: "9 hrs", hoursMr: "9 तास", total: 131 },
  { id: "balanced", marathi: "मध्यम वेळ", english: "Balanced", perWeek: 18, hours: "13.5 hrs", hoursMr: "13.5 तास", total: 196 },
  { id: "intensive", marathi: "जास्त वेळ", english: "Intensive", perWeek: 25, hours: "18.75 hrs", hoursMr: "18.75 तास", total: 272 },
];

export const NAV_LINKS = [
  { href: "#parents", en: "For Parents", mr: "पालकांसाठी" },
  { href: "#previews", en: "Page Previews", mr: "पानांची झलक" },
  { href: "#inside", en: "What's Inside", mr: "काय मिळते" },
  { href: "#plan", en: "4-Phase Plan", mr: "4 टप्पे" },
  { href: "#faq", en: "FAQ", mr: "प्रश्नोत्तरे" },
] as const;

export const PHASES = [
  {
    n: 1,
    start: "2026-11-30",
    end: "2027-01-03",
    dates: "30 Nov – 3 Jan",
    datesMr: "30 नोव्हें – 3 जाने",
    weeks: "Weeks 1–5",
    weeksMr: "आठवडे 1–5",
    marathi: "धडे पूर्ण करणे व पहिली उजळणी",
    english: "Complete pending chapters and do your 1st revision.",
    englishMr: "प्रलंबित धडे पूर्ण करा आणि पहिली उजळणी करा.",
  },
  {
    n: 2,
    start: "2027-01-04",
    end: "2027-01-24",
    dates: "4 Jan – 24 Jan",
    datesMr: "4 जाने – 24 जाने",
    weeks: "Weeks 6–8",
    weeksMr: "आठवडे 6–8",
    marathi: "दुसरी उजळणी व सराव पेपर",
    english: "2nd revision and core-subject mock papers: Maths (W6), Science (W7), Social Science (W8).",
    englishMr: "दुसरी उजळणी आणि मुख्य विषयांचे सराव पेपर: गणित (आठवडा 6), विज्ञान (आठवडा 7), सामाजिक शास्त्रे (आठवडा 8).",
  },
  {
    n: 3,
    start: "2027-01-25",
    end: "2027-02-14",
    dates: "25 Jan – 14 Feb",
    datesMr: "25 जाने – 14 फेब्रु",
    weeks: "Weeks 9–11",
    weeksMr: "आठवडे 9–11",
    marathi: "भाषा सराव पेपर व शेवटची हलकी उजळणी",
    english: "Language mock papers, school practicals and orals window, final light Marathi revision.",
    englishMr: "भाषा सराव पेपर, शाळेतील प्रात्यक्षिके व तोंडी परीक्षांचा काळ, शेवटची हलकी मराठी उजळणी.",
  },
  {
    n: 4,
    start: "2027-02-15",
    end: "2027-03-15",
    dates: "15 Feb – 15 Mar",
    datesMr: "15 फेब्रु – 15 मार्च",
    weeks: "Exam window",
    weeksMr: "परीक्षेचा काळ",
    marathi: "परीक्षेच्या काळाचा क्रम",
    english:
      "Day-by-day gap-day plans from Marathi (15 Feb) through Algebra (2 Mar), Geometry (4 Mar), Science 1 (8 Mar), Science 2 (11 Mar), History–Pol Sci (13 Mar) to Geography (15 Mar).",
    englishMr:
      "मराठी (15 फेब्रु) पासून बीजगणित (2 मार्च), भूमिती (4 मार्च), विज्ञान 1 (8 मार्च), विज्ञान 2 (11 मार्च), इतिहास–राज्यशास्त्र (13 मार्च) ते भूगोल (15 मार्च) पर्यंत गॅप दिवसांचे रोजचे नियोजन.",
  },
] as const;

export interface FaqItem {
  question: string;
  /** English answer. Omitted for questions that already exist in the product catalogue (looked up by question text). */
  answer?: string;
  mr: { question: string; answer: string };
}

export const FAQ_ORDER: readonly FaqItem[] = [
  {
    question: "How do I receive the planner?",
    mr: {
      question: "प्लॅनर मला कसा मिळेल?",
      answer:
        "पेमेंट पक्के झाल्यावर तुम्ही सर्व 6 फाइल्स (मराठी माध्यमाच्या 3 आणि Semi-English माध्यमाच्या 3) कन्फर्मेशन पानावरून डाउनलोड करू शकता. त्या तुम्ही व्हेरिफाय केलेल्या ईमेलवरही येतात; फाइल्स बसल्या तर अटॅच होतात, नाहीतर सुरक्षित लिंक म्हणून.",
    },
  },
  {
    question: "What is the Semi-English edition?",
    mr: {
      question: "Semi-English आवृत्ती म्हणजे काय?",
      answer:
        "ही त्याच प्लॅनरची आवृत्ती आहे, जे विद्यार्थी गणित आणि विज्ञान इंग्रजीतून शिकतात त्यांच्यासाठी. परीक्षेच्या तारखा, 52 A4 पाने, 16 प्रिंट करायची छापा पाने आणि 134 फोन स्क्रीन दोन्ही आवृत्त्यांत सारख्याच आहेत. गणित व विज्ञानाची नावे इंग्रजीत आहेत आणि पालकांसाठी मराठी अर्थ पाने 3, 5 आणि 43 वर दिले आहेत. एकाच ₹149 च्या खरेदीत दोन्ही आवृत्त्या मिळतात, म्हणजे एकूण 6 फाइल्स.",
    },
  },
  {
    question: "How many times can I download each file?",
    mr: {
      question: "प्रत्येक फाइल किती वेळा डाउनलोड करता येते?",
      answer:
        "तुमच्या वैयक्तिक लिंकवरून प्रत्येक फाइल 10 वेळा डाउनलोड करता येते आणि प्रत्येक फाइलची मोजणी वेगवेगळी होते. एका फाइलचे डाउनलोड संपले तरी इतरांवर परिणाम होत नाही. लिंक 72 तास चालू राहते. लिंक हरवली किंवा जास्त डाउनलोड हवे असतील, तर ऑर्डर संदर्भ क्रमांकासह सपोर्टला लिहा. आधी डाउनलोड केलेल्या आणि ईमेलला जोडलेल्या फाइल्स तुमच्याकडेच राहतात.",
    },
  },
  {
    question: "I am starting in December, January or February. Is it too late?",
    answer:
      "No. Start any day. Complete the setup in 2 days and jump straight into the current week's card. You do not need to make up the weeks you missed (see Pages 10 and 42). The planner works right up to the final exam on 15 March 2027.",
    mr: {
      question: "मी डिसेंबर, जानेवारी किंवा फेब्रुवारीत सुरू करतोय. उशीर झाला का?",
      answer:
        "नाही. कोणत्याही दिवशी सुरू करा. 2 दिवसांत सेटअप पूर्ण करा आणि थेट चालू आठवड्याच्या कार्डवर या. मागे राहिलेले आठवडे भरून काढायची गरज नाही (पाने 10 व 42 पाहा). प्लॅनर 15 मार्च 2027 च्या शेवटच्या पेपरपर्यंत उपयोगी पडतो.",
    },
  },
  {
    question: "Do I have to print all 52 pages?",
    answer:
      "No. Print only the pages marked छापा: 16 pages for Path A, B or C, or 17 pages for the Custom Path. The remaining pages are for reading or on-screen use.",
    mr: {
      question: "52 पाने सगळी प्रिंट करावी लागतात का?",
      answer:
        "नाही. फक्त छापा खूण असलेली पाने प्रिंट करा: मार्ग A, B किंवा C साठी 16 पाने, किंवा स्वतःच्या मार्गासाठी 17 पाने. बाकीची पाने वाचण्यासाठी किंवा स्क्रीनवर वापरण्यासाठी आहेत.",
    },
  },
  {
    question: "What if the Maharashtra Board changes an exam date or timetable?",
    answer:
      "If MSBSHSE changes any exam date, time or subject code, every buyer receives the revised files free by email within 48 hours.",
    mr: {
      question: "महाराष्ट्र बोर्डाने परीक्षेची तारीख किंवा वेळापत्रक बदलले तर?",
      answer:
        "MSBSHSE ने कोणतीही परीक्षेची तारीख, वेळ किंवा विषय कोड बदलला, तर सर्व खरेदीदारांना सुधारित फाइल्स 48 तासांत ईमेलने मोफत मिळतात.",
    },
  },
  {
    question: "What if my child has a different language combination or vocational subject?",
    answer:
      "The Custom Path covers it: blank planning grids on Page 7 and a Weeks 9–11 template on Page 30, plus vocational notes on Page 35.",
    mr: {
      question: "माझ्या पाल्याचे भाषा विषय वेगळे असतील किंवा व्यावसायिक विषय असेल तर?",
      answer:
        "स्वतःचा मार्ग (Custom Path) यासाठीच आहे: पान 7 वर रिकामे नियोजन तक्ते, पान 30 वर आठवडे 9–11 चा आराखडा आणि पान 35 वर व्यावसायिक विषयांच्या सूचना.",
    },
  },
  {
    question: "Does this include chapter notes or sample question papers?",
    answer:
      "No. It is a study and revision execution system built to work alongside your Balbharati textbooks and school or board sample papers.",
    mr: {
      question: "यात धड्यांच्या नोट्स किंवा नमुना प्रश्नपत्रिका आहेत का?",
      answer:
        "नाही. हा अभ्यास आणि उजळणी राबवण्याचा आराखडा आहे. तो तुमच्या बालभारती पाठ्यपुस्तकांसोबत आणि शाळेच्या किंवा बोर्डाच्या नमुना प्रश्नपत्रिकांसोबत वापरायचा आहे.",
    },
  },
  {
    question: "Is this an official publication?",
    answer:
      "No. It is an independent study planner and is not published by or affiliated with MSBSHSE or any government body. Always verify final dates against your school's printed timetable and your Hall Ticket.",
    mr: {
      question: "हे अधिकृत प्रकाशन आहे का?",
      answer:
        "नाही. हा स्वतंत्र अभ्यास प्लॅनर आहे. MSBSHSE किंवा कोणत्याही सरकारी संस्थेने तो प्रकाशित केलेला नाही आणि तो त्यांच्याशी संलग्न नाही. अंतिम तारखा नेहमी शाळेचे छापील वेळापत्रक आणि हॉल तिकिट यांच्याशी पडताळून पाहा.",
    },
  },
];
