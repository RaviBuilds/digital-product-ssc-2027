"use client";

import { useT } from "./i18n";
import { Check, Section } from "./ui";

const FILES = [
  {
    en: {
      title: "A4 Print PDF",
      meta: "52 pages • print only 16–17",
      points: [
        "Pages marked छापा cover every tracker, weekly card, the mistake log and your exam-gap plan.",
        "Made for handwritten ticking: tick each 45-minute session as you finish it.",
        "Print 16 pages (Path A, B, C) or 17 pages (Custom Path), not all 52.",
      ],
    },
    mr: {
      title: "A4 प्रिंट PDF",
      meta: "52 पाने • फक्त 16–17 प्रिंट करा",
      points: [
        "छापा खूण असलेल्या पानांवर सर्व ट्रॅकर, आठवड्याची कार्डे, चुकांची नोंद आणि परीक्षेतील गॅप योजना आहे.",
        "हाताने टिक करण्यासाठी बनवलेले: प्रत्येक 45 मिनिटांचे सत्र संपले की टिक करा.",
        "16 पाने (मार्ग A, B, C) किंवा 17 पाने (स्वतःचा मार्ग) प्रिंट करा, सर्व 52 नाही.",
      ],
    },
    icon: <path d="M7 3h7l5 5v13H7V3Zm7 0v5h5M10 13h6M10 17h6" />,
  },
  {
    en: {
      title: "Phone-Friendly PDF",
      meta: "Sized for a mobile screen",
      points: [
        "Reflowed so you read it on a phone without pinch-zooming.",
        "Keep the plan with you on the bus, at tuition or at a relative's house.",
        "Same plan as the A4 file, in a phone-sized layout.",
      ],
    },
    mr: {
      title: "फोनसाठी PDF",
      meta: "मोबाइल स्क्रीनच्या आकारात",
      points: [
        "फोनवर वाचण्यासाठी पुन्हा मांडलेला, पिंच-झूम करावे लागत नाही.",
        "बसमध्ये, क्लासमध्ये किंवा नातेवाइकांकडे प्लॅन सोबत ठेवा.",
        "A4 फाइलसारखाच प्लॅन, फोनच्या आकाराच्या मांडणीत.",
      ],
    },
    icon: <path d="M8 2h8a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm3 17h2" />,
  },
  {
    en: {
      title: "Searchable HTML Companion",
      meta: "One offline-ready file",
      points: [
        "Opens in any phone or laptop browser.",
        "Type a Marathi keyword to jump straight to the page you need.",
        "Browse the whole planner digitally without printing.",
      ],
    },
    mr: {
      title: "शोधता येणारा HTML साथीदार",
      meta: "एक ऑफलाइन चालणारी फाइल",
      points: [
        "कोणत्याही फोन किंवा लॅपटॉपच्या ब्राउझरमध्ये उघडते.",
        "मराठी शब्द टाइप करा आणि हव्या त्या पानावर थेट जा.",
        "प्रिंट न करता संपूर्ण प्लॅनर डिजिटल वाचा.",
      ],
    },
    icon: <path d="M10.5 3a7.5 7.5 0 1 0 4.6 13.4L20 21l1-1-4.9-4.9A7.5 7.5 0 0 0 10.5 3Z" />,
  },
];

export function Bundle() {
  const t = useT();
  return (
    <Section
      id="inside"
      tone="white"
      eyebrow={t("What's inside", "आत काय आहे")}
      title={t("What you get in the 3-file bundle", "3 फाइल्सच्या बंडलमध्ये काय मिळते")}
      intro={t(
        "One purchase, three files, one plan. Use whichever format suits the moment.",
        "एकदा खरेदी, तीन फाइल्स, एकच प्लॅन. जेव्हा जी सोयीची तीच वापरा.",
      )}
    >
      <div className="grid gap-5 md:grid-cols-3">
        {FILES.map((f) => {
          const c = t(f.en, f.mr);
          return (
            <div key={f.en.title} className="rounded-2xl border border-line bg-paper p-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy text-white">
                <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  {f.icon}
                </svg>
              </div>
              <h3 className="mt-4 text-lg font-bold text-navy">{c.title}</h3>
              <p className="text-xs font-semibold text-saffron-ink">{c.meta}</p>
              <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-ink">
                {c.points.map((p) => (
                  <Check key={p}>{p}</Check>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex flex-col gap-2 rounded-2xl bg-navy px-5 py-4 text-sm text-white sm:flex-row sm:items-center sm:gap-6">
        <span className="font-bold text-amber-300">{t("Delivery", "वितरण")}</span>
        <span>{t("Instant download on the confirmation page after payment.", "पेमेंटनंतर कन्फर्मेशन पानावर लगेच डाउनलोड.")}</span>
        <span>
          {t(
            "A copy goes to your verified email, attached or as a secure link.",
            "तुमच्या व्हेरिफाय केलेल्या ईमेलवर कॉपी येते, अटॅचमेंट म्हणून किंवा सुरक्षित लिंक म्हणून.",
          )}
        </span>
      </div>
    </Section>
  );
}
