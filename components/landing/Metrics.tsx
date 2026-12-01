"use client";

import { useT } from "./i18n";
import { Container } from "./ui";

/** Proof strip. The hero artwork already shows the timetable, 16-page and 45-minute badges, so this adds what it does not. */
export function Metrics() {
  const t = useT();
  const metrics = [
    {
      value: t("Official 2027 Timetable Mapped", "अधिकृत 2027 वेळापत्रकानुसार"),
      label: t(
        "Verified against MSBSHSE Feb–Mar 2027 dates (9 Nov 2026 release)",
        "MSBSHSE च्या फेब्रु–मार्च 2027 तारखांशी पडताळलेले (9 नोव्हेंबर 2026 रोजी प्रसिद्ध)",
      ),
    },
    {
      value: t("Built-In Mistake Log (Page 33)", "चुकांची नोंद तयार (पान 33)"),
      label: t(
        "Tracks 4 error types so repeated weak chapters auto-prioritize every Sunday",
        "4 प्रकारच्या चुका नोंदवते, त्यामुळे वारंवार चुकलेले धडे दर रविवारी आपोआप आधी येतात",
      ),
    },
    {
      value: t("Parent & Home Rules Guide (Pages 43–46)", "पालक व घरचे नियम मार्गदर्शक (पाने 43–46)"),
      label: t(
        "One-page exam dates & stress-free weekly check-ins",
        "परीक्षेच्या तारखा एका पानावर आणि तणावमुक्त साप्ताहिक आढावा",
      ),
    },
    {
      value: t("48-Hr Free Timetable Updates", "48 तासांत मोफत वेळापत्रक अपडेट"),
      label: t(
        "Revised files emailed free if the Board shifts any date or code",
        "बोर्डाने कोणतीही तारीख किंवा कोड बदलल्यास सुधारित फाइल्स ईमेलने मोफत",
      ),
    },
  ];
  return (
    <section aria-label={t("Planner at a glance", "प्लॅनर एका नजरेत")} className="border-b border-line bg-white py-8 md:py-10">
      <Container>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 md:gap-4">
          {metrics.map((m, i) => (
            <div key={i} className="rounded-2xl border border-line bg-paper p-4 md:p-5">
              <dt className="text-base font-extrabold leading-snug text-navy md:text-[1.05rem]">{m.value}</dt>
              <dd className="mt-1.5 text-xs leading-relaxed text-muted md:text-sm">{m.label}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
