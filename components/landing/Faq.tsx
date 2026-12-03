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
      index={8}
      indent
      kicker={t("Questions", "प्रश्नोत्तरे")}
      title={t("What parents ask before buying.", "खरेदीपूर्वी पालक विचारतात ते प्रश्न.")}
    >
      <div className="border-t-2 border-ink-900">
        {items.map((f) => (
          <details key={f.question} className="group border-b border-ink-900/15">
            <summary className="flex cursor-pointer items-start justify-between gap-5 py-5 text-left">
              <span className="font-display text-[1.15rem] font-semibold leading-snug text-ink-900 sm:text-[1.3rem]">{f.question}</span>
              <span
                aria-hidden
                className="relative mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-1 ring-ink-900/25 transition group-open:bg-ink-900 group-open:ring-ink-900"
              >
                <span className="absolute h-0.5 w-3 rounded bg-ink-900 group-open:bg-cream" />
                <span className="absolute h-3 w-0.5 rounded bg-ink-900 transition-transform duration-200 group-open:rotate-90 group-open:bg-cream" />
              </span>
            </summary>
            <p className="max-w-2xl pb-6 pr-10 text-[1rem] leading-relaxed text-ink">{f.answer}</p>
          </details>
        ))}
      </div>
      <p className="mt-6 text-[0.9375rem] text-ink/75">
        {t("Something else? Write to ", "आणखी काही विचारायचे आहे? लिहा: ")}
        <a className="inline-block whitespace-nowrap font-bold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4" href={`mailto:${PRODUCT.email.supportEmail}`}>
          {PRODUCT.email.supportEmail}
        </a>
      </p>
    </Section>
  );
}
