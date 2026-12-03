"use client";

import { useT } from "./i18n";
import { Container } from "./ui";

/** The planner in four numbers, set large like a printed index. */
export function Metrics() {
  const t = useT();
  const facts = [
    {
      n: "16",
      label: t("pages to print", "पाने प्रिंट करा"),
      note: t("of 52, the ones marked छापा", "52 पैकी, छापा खूण असलेली"),
    },
    {
      n: "45",
      label: t("minutes per session", "मिनिटांचे एक सत्र"),
      note: t("then a 10-minute break", "त्यानंतर 10 मिनिटे विश्रांती"),
    },
    {
      n: "106",
      label: t("days planned", "दिवसांचे नियोजन"),
      note: t("30 Nov 2026 to 15 Mar 2027", "30 नोव्हें 2026 ते 15 मार्च 2027"),
    },
    {
      n: "48",
      label: t("hours to a free update", "तासांत मोफत अपडेट"),
      note: t("if the Board changes a date", "बोर्डाने तारीख बदलल्यास"),
    },
  ];
  return (
    <section aria-label={t("The planner in numbers", "प्लॅनर आकड्यांत")} className="bg-ink-900 grain-dark text-cream">
      <Container>
        <dl className="grid grid-cols-2 md:grid-cols-4">
          {facts.map((f, i) => (
            <div
              key={f.n}
              className={`flex flex-col py-7 md:py-10 ${i % 2 === 1 ? "border-l border-cream/15 pl-5" : "pr-5"} ${
                i > 1 ? "border-t border-cream/15 md:border-t-0" : ""
              } md:border-l md:px-6 md:first:border-l-0 md:first:pl-0`}
            >
              <dt className="order-2 mt-1 text-[0.9375rem] font-bold leading-snug text-cream">{f.label}</dt>
              <dd className="order-1 font-display text-[3.25rem] font-semibold leading-none tabular-nums text-marigold md:text-[4.25rem]">
                {f.n}
              </dd>
              <dd className="order-3 mt-1 text-[0.8125rem] leading-snug text-cream/65">{f.note}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
