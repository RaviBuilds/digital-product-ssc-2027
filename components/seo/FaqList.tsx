import type { FaqEntry } from "@/lib/seo/schema";
import type { RouteLang } from "@/lib/seo/routes";
import { H2 } from "./prose";

/** Visible FAQ. Reads the same array as the FAQPage JSON-LD (lib/seo/faqs.ts), so the two cannot differ. */
export function FaqList({ items, lang }: { items: readonly FaqEntry[]; lang: RouteLang }) {
  return (
    <section aria-labelledby="faq-title">
      <H2 id="faq-title">{lang === "mr" ? "नेहमी विचारले जाणारे प्रश्न" : "Frequently asked questions"}</H2>
      <div className="mt-5 border-t-2 border-ink-900">
        {items.map((f) => (
          <details key={f.question} className="group border-b border-ink-900/15">
            <summary className="flex cursor-pointer items-start justify-between gap-5 py-4 text-left">
              <span className="font-display text-[1.1rem] font-semibold leading-snug text-ink-900 sm:text-[1.2rem]">{f.question}</span>
              <span
                aria-hidden
                className="relative mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-1 ring-ink-900/25 transition group-open:bg-ink-900 group-open:ring-ink-900"
              >
                <span className="absolute h-0.5 w-3 rounded bg-ink-900 group-open:bg-cream" />
                <span className="absolute h-3 w-0.5 rounded bg-ink-900 transition-transform duration-200 group-open:rotate-90 group-open:bg-cream" />
              </span>
            </summary>
            <p className="max-w-[68ch] pb-5 pr-10 text-[1.0625rem] leading-relaxed text-ink">{f.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
