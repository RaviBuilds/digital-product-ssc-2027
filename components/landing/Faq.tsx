"use client";

import { PRODUCT } from "@/lib/config";
import { FAQ_ORDER } from "./content";
import { useLang, useT } from "./i18n";
import { Section } from "./ui";

/** Existing catalogue answers are kept verbatim in English; new buyer-objection answers come from content.ts. */
export function Faq() {
  const t = useT();
  const lang = useLang();
  const fromCatalogue = new Map(PRODUCT.landing.faq.map((f) => [f.question, f.answer]));
  const items = FAQ_ORDER.map((f) => ({
    question: lang === "mr" ? f.mr.question : f.question,
    answer: lang === "mr" ? f.mr.answer : (f.answer ?? fromCatalogue.get(f.question) ?? ""),
  })).filter((f) => f.answer);

  return (
    <Section
      id="faq"
      eyebrow={t("FAQ", "प्रश्नोत्तरे")}
      title={t("Questions parents and students ask", "पालक आणि विद्यार्थ्यांचे नेहमीचे प्रश्न")}
    >
      <div className="max-w-3xl space-y-3">
        {items.map((f) => (
          <details key={f.question} className="group rounded-xl border border-line bg-white transition open:shadow-md">
            <summary className="flex cursor-pointer items-center justify-between gap-4 rounded-xl p-5 text-base font-semibold text-navy">
              {f.question}
              <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m5 8 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <p className="px-5 pb-5 text-sm leading-relaxed text-ink">{f.answer}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}
