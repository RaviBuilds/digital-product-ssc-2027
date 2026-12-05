"use client";

import { useT } from "./i18n";
import { Section, Tick, useNumeral } from "./ui";
import { COVER_IMAGE, IMAGE_ALT } from "@/lib/seo/images";

/** The six files (two editions of three) as a printed table of contents, next to the planner itself. */
export function Bundle() {
  const t = useT();
  const num = useNumeral();
  const editions = [
    t("Marathi Medium · 3 files", "मराठी माध्यम · 3 फाइल्स"),
    t("Semi-English Medium (Maths & Science in English) · 3 files", "Semi-English माध्यम (गणित व विज्ञान इंग्रजीत) · 3 फाइल्स"),
  ];
  const files = [
    {
      title: t("A4 print PDF", "A4 प्रिंट PDF"),
      meta: t("52 pages × 2 editions", "52 पाने × 2 आवृत्त्या"),
      body: t(
        "In each edition, print only the 16–17 pages marked छापा: trackers, weekly cards, the mistake log and the exam gap-day plan. Tick each 45-minute session by hand.",
        "प्रत्येक आवृत्तीत छापा खूण असलेली फक्त 16–17 पाने प्रिंट करा: ट्रॅकर, आठवड्याची कार्डे, चुकांची नोंद आणि परीक्षेतील गॅप योजना. प्रत्येक 45 मिनिटांचे सत्र हाताने टिक करा.",
      ),
    },
    {
      title: t("Phone PDF", "फोनसाठी PDF"),
      meta: t("134 phone screens × 2", "134 फोन स्क्रीन × 2"),
      body: t(
        "The same plan laid out for a phone screen, readable without pinch-zooming. Keep it with you at tuition or on the bus.",
        "तोच प्लॅन फोनच्या स्क्रीनसाठी मांडलेला, पिंच-झूम न करता वाचता येतो. क्लासला, बसमध्ये सोबत ठेवा.",
      ),
    },
    {
      title: t("Searchable HTML", "शोधता येणारा HTML"),
      meta: t("works offline · × 2", "ऑफलाइन चालतो · × 2"),
      body: t(
        "One file that opens in any browser. Type a Marathi word and jump straight to the page you need.",
        "कोणत्याही ब्राउझरमध्ये उघडणारी एक फाइल. मराठी शब्द टाइप करा आणि हव्या त्या पानावर थेट जा.",
      ),
    },
  ];
  const delivery = [
    t(
      "Both editions have identical exam dates: 52 A4 pages, 16 printable छापा pages and 134 phone screens",
      "दोन्ही आवृत्त्यांमध्ये परीक्षेच्या तारखा सारख्याच: 52 A4 पाने, 16 प्रिंट करायची छापा पाने आणि 134 फोन स्क्रीन",
    ),
    t(
      "Semi-English: Maths and Science labels in English, with Marathi parent glosses on pages 3, 5 and 43",
      "Semi-English: गणित व विज्ञानाची नावे इंग्रजीत, पालकांसाठी मराठी अर्थ पाने 3, 5 आणि 43 वर",
    ),
    t("Download on the confirmation page right after payment", "पेमेंटनंतर लगेच कन्फर्मेशन पानावर डाउनलोड"),
    t("A copy in your verified email", "व्हेरिफाय केलेल्या ईमेलवरही कॉपी"),
    t("Board changes a date? Revised files free within 48 hours", "बोर्डाने तारीख बदलली? 48 तासांत सुधारित फाइल्स मोफत"),
  ];

  return (
    <Section
      id="inside"
      index={4}
      tone="sheet"
      kicker={t("What you get", "काय मिळते")}
      title={t("One purchase. Both editions. Six files.", "एकदा खरेदी. दोन्ही आवृत्त्या. सहा फाइल्स.")}
    >
      <div className="grid items-center gap-12 md:grid-cols-12 md:gap-8">
        <div className="md:col-span-5">
          <div className="relative mx-auto w-[70%] max-w-[19rem] md:w-[86%]">
            <div aria-hidden className="absolute inset-0 translate-x-4 translate-y-2 rotate-[5deg] rounded-[2px] bg-white shadow-sheet ring-1 ring-ink-900/5" />
            <div aria-hidden className="absolute inset-0 translate-x-2 translate-y-1 rotate-[2.5deg] rounded-[2px] bg-white shadow-sheet ring-1 ring-ink-900/5" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={COVER_IMAGE.src}
              alt={IMAGE_ALT.cover}
              width={COVER_IMAGE.width}
              height={COVER_IMAGE.height}
              loading="lazy"
              decoding="async"
              className="relative w-full -rotate-[1.5deg] rounded-[2px] shadow-photo ring-1 ring-ink-900/10"
            />
            <span
              lang="mr"
              className="absolute -right-4 top-8 rotate-[10deg] rounded-[5px] border-[2.5px] border-pen/80 bg-sheet/80 px-2 pb-0.5 pt-1.5 text-base font-extrabold leading-none text-pen/90"
            >
              छापा
            </span>
          </div>
        </div>

        <div className="md:col-span-7 md:pl-6">
          <p className="mb-3 text-[0.9375rem] font-bold leading-snug text-ink-900">
            {editions[0]}
            <span aria-hidden className="mx-2 text-ink-900/40">+</span>
            {editions[1]}
          </p>
          <ol className="border-t-2 border-ink-900">
            {files.map((f, i) => (
              <li key={f.title} className="border-b border-ink-900/15 py-5 md:py-6">
                <div className="flex items-baseline">
                  <span className="w-8 shrink-0 font-display text-lg font-semibold text-saffron-deep">{num(i + 1)}</span>
                  <h3 className="font-display text-[1.35rem] font-semibold leading-snug text-ink-900 md:text-[1.6rem]">{f.title}</h3>
                  <span aria-hidden className="leader" />
                  <span className="whitespace-nowrap text-[0.875rem] font-bold text-ink-900/80">{f.meta}</span>
                </div>
                <p className="mt-1.5 pl-8 text-[1rem] leading-relaxed text-ink">{f.body}</p>
              </li>
            ))}
          </ol>
          <ul className="mt-6 space-y-2.5">
            {delivery.map((d) => (
              <li key={d} className="flex gap-2.5 text-[0.9375rem] font-semibold leading-snug text-ink-900">
                <Tick className="mt-0.5 h-[1.1rem] w-[1.1rem] text-teal" />
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}
