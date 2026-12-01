"use client";

import { useT } from "./i18n";
import { Check, Section } from "./ui";

export function Audience() {
  const t = useT();
  const notItems = [
    t("Textbook notes. Use your own Balbharati textbooks.", "पाठ्यपुस्तकातील नोट्स नाहीत. तुमची बालभारती पुस्तके वापरा."),
    t(
      "Predicted questions or question banks. Use school and board sample papers.",
      "अपेक्षित प्रश्न किंवा प्रश्नसंच नाहीत. शाळेच्या आणि बोर्डाच्या नमुना प्रश्नपत्रिका वापरा.",
    ),
    t("A promise of marks. No planner can give one.", "गुणांची हमी नाही. कोणताही प्लॅनर ती देऊ शकत नाही."),
  ];
  return (
    <Section
      tone="white"
      eyebrow={t("Students and parents", "विद्यार्थी आणि पालक")}
      title={t("Designed for calm students and reassured parents", "शांत विद्यार्थी आणि निश्चिंत पालकांसाठी")}
      intro={t(
        "A plan both sides can read in minutes, so the evening is about studying, not arguing about it.",
        "दोघांनाही काही मिनिटांत वाचता येणारा प्लॅन, म्हणजे संध्याकाळ वादात नाही, अभ्यासात जाते.",
      )}
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-line bg-paper p-6">
          <h3 className="text-lg font-bold text-navy">{t("For students", "विद्यार्थ्यांसाठी")}</h3>
          <ul className="mt-4 space-y-3 text-sm leading-relaxed text-ink">
            <Check>{t("45-minute focus sessions with a 10-minute break built in.", "45 मिनिटांची एकाग्र सत्रे, 10 मिनिटांच्या विश्रांतीसह.")}</Check>
            <Check>
              {t(
                "Fall-behind recovery rules on Page 42, so one missed day never ruins the plan.",
                "पान 42 वर मागे पडल्यास सावरण्याचे नियम, त्यामुळे एक दिवस चुकला तरी प्लॅन बिघडत नाही.",
              )}
            </Check>
            <Check>
              {t(
                "No overload the night before an exam: gap days end with rest and tomorrow's preparation.",
                "परीक्षेच्या आदल्या रात्री ताण नाही: गॅप दिवसाचा शेवट आराम आणि उद्याच्या तयारीने होतो.",
              )}
            </Check>
          </ul>
        </div>
        <div className="rounded-2xl border border-line bg-paper p-6">
          <h3 className="text-lg font-bold text-navy">{t("For parents", "पालकांसाठी")}</h3>
          <ul className="mt-4 space-y-3 text-sm leading-relaxed text-ink">
            <Check>{t("Know every important date on one page.", "सर्व महत्त्वाच्या तारखा एका पानावर.")}</Check>
            <Check>
              {t(
                "Review the Sunday card in about 10 minutes, without nagging.",
                "रविवारचे कार्ड सुमारे 10 मिनिटांत पाहा, मागे लागल्याशिवाय.",
              )}
            </Check>
            <Check>
              {t(
                "Phone and sleep rules agreed together and signed by both (घरचे नियम).",
                "फोन आणि झोपेचे नियम दोघांनी मिळून ठरवून सही करायचे (घरचे नियम).",
              )}
            </Check>
          </ul>
        </div>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-navy/15 bg-navy p-6 text-white">
          <h3 className="text-sm font-bold uppercase tracking-wide text-amber-300">{t("What this is", "हे काय आहे")}</h3>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed">
            <Check>{t("A structured day-by-day timetable", "रोजचे शिस्तबद्ध वेळापत्रक")}</Check>
            <Check>{t("Weekly action cards and chapter progress trackers", "आठवड्याची कृती कार्डे आणि धड्यांचे प्रगती ट्रॅकर")}</Check>
            <Check>{t("A mock-test schedule and the mistake log", "सराव परीक्षांचे वेळापत्रक आणि चुकांची नोंद")}</Check>
            <Check>{t("A parent guide with home rules", "घरच्या नियमांसह पालक मार्गदर्शक")}</Check>
          </ul>
        </div>
        <div className="rounded-2xl border border-line bg-paper p-6">
          <h3 className="text-sm font-bold uppercase tracking-wide text-saffron-ink">{t("What this is not", "हे काय नाही")}</h3>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ink">
            {notItems.map((x) => (
              <li key={x} className="flex gap-2.5">
                <span aria-hidden className="mt-0.5 font-bold text-muted">×</span>
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}
