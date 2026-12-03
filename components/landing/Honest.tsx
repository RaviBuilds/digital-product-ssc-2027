"use client";

import { PRODUCT } from "@/lib/config";
import { useT } from "./i18n";
import { Section, Tick } from "./ui";

/** Plain statement of what the planner is and is not, followed by a short signed note from the maker. */
export function Honest() {
  const t = useT();
  const email = PRODUCT.email.supportEmail;
  const is = [
    t("A day-by-day study timetable", "दिवसावार अभ्यासाचे वेळापत्रक"),
    t("Weekly action cards and chapter trackers", "आठवड्याची कृती कार्डे आणि धड्यांचे ट्रॅकर"),
    t("A mock-test schedule and a mistake log (Page 33)", "सराव परीक्षांचे वेळापत्रक आणि चुकांची नोंद (पान 33)"),
    t("A parent guide with home rules", "घरच्या नियमांसह पालक मार्गदर्शक"),
    t("Checked against the Board's 2027 dates (released 9 Nov 2026)", "बोर्डाच्या 2027 तारखांशी पडताळलेले (9 नोव्हेंबर 2026 चे वेळापत्रक)"),
  ];
  const isNot = [
    t("Textbook notes. Use your Balbharati textbooks.", "पाठ्यपुस्तकाच्या नोट्स नाहीत. बालभारतीची पुस्तके वापरा."),
    t("Predicted questions or a question bank.", "अपेक्षित प्रश्न किंवा प्रश्नसंच नाहीत."),
    t("A promise of marks. No planner can give one.", "गुणांची हमी नाही. कोणताही प्लॅनर ती देऊ शकत नाही."),
    t("An official Board publication.", "बोर्डाचे अधिकृत प्रकाशन नाही."),
  ];

  return (
    <Section
      id="honest"
      index={7}
      tone="sheet"
      indent
      kicker={t("Plainly", "स्पष्टपणे")}
      title={t("What this planner is, and what it is not.", "हा प्लॅनर काय आहे, आणि काय नाही.")}
    >
      <div className="grid gap-10 sm:grid-cols-2 sm:gap-8">
        <div>
          <h3 className="border-b-2 border-teal pb-2 text-[0.8125rem] font-extrabold uppercase tracking-[0.16em] text-teal">
            {t("It is", "हे आहे")}
          </h3>
          <ul className="mt-4 space-y-3">
            {is.map((x) => (
              <li key={x} className="flex gap-2.5 text-[1rem] font-semibold leading-snug text-ink-900">
                <Tick className="mt-0.5 text-teal" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="border-b-2 border-pen pb-2 text-[0.8125rem] font-extrabold uppercase tracking-[0.16em] text-pen">
            {t("It is not", "हे नाही")}
          </h3>
          <ul className="mt-4 space-y-3">
            {isNot.map((x) => (
              <li key={x} className="flex gap-2.5 text-[1rem] leading-snug text-ink">
                <svg aria-hidden viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-pen" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M6 6.5c4 3.5 8 7.6 12 11.5M17.5 6c-3.8 3.6-7.6 7.8-11.3 12" />
                </svg>
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <aside aria-labelledby="why-built" className="mt-14 border-l-4 border-marigold bg-cream py-6 pl-5 pr-5 sm:pl-7">
        <h3 id="why-built" className="font-display text-[1.35rem] font-semibold text-ink-900">
          {t("Why we built it", "आम्ही हा प्लॅनर का बनवला")}
        </h3>
        <p className="mt-2 max-w-2xl text-[1rem] leading-relaxed text-ink">
          {t(
            "It was built independently around the 2027 Board timetable, not copied from any publisher. The weekly cards and mistake log follow practice testing and spaced revision, two techniques rated high-utility in Dunlosky et al. (2013).",
            "हा प्लॅनर 2027 च्या बोर्ड वेळापत्रकाभोवती स्वतंत्रपणे तयार केला आहे, कोणत्याही प्रकाशकाकडून घेतलेला नाही. आठवड्याची कार्डे आणि चुकांची नोंद सराव चाचण्या आणि अंतराने उजळणी या दोन तंत्रांवर आधारित आहेत. Dunlosky आणि इतर (2013) यांच्या संशोधनात ही तंत्रे अत्यंत उपयुक्त ठरली आहेत.",
          )}
        </p>
        <p className="mt-3 text-[1rem] leading-relaxed text-ink">
          {t("A question, or a date that does not match? Write to us: ", "प्रश्न आहे, किंवा तारीख जुळत नाही? थेट लिहा: ")}
          <a className="inline-block whitespace-nowrap font-bold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4" href={`mailto:${email}`}>
            {email}
          </a>
        </p>
        <p className="mt-4 font-hand text-xl text-ink-900/80">— PHIXL</p>
      </aside>
    </Section>
  );
}
