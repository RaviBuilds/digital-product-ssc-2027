import type { ReactNode } from "react";
import { FAQS } from "@/lib/seo/faqs";
import { articleNode, breadcrumbNode, faqNode, graph } from "@/lib/seo/schema";
import { getRoute, type RouteDef } from "@/lib/seo/routes";
import { Breadcrumbs } from "./Breadcrumbs";
import { FaqList } from "./FaqList";
import { GuideCta } from "./GuideCta";
import { JsonLd } from "./JsonLd";
import { RelatedGuides } from "./RelatedGuides";
import { StickyGuideCta } from "./StickyGuideCta";

const BOTTOM = {
  en: {
    heading: "Every study day up to 15 March, already planned",
    body: "52-page SSC 2027 planner in two editions, Marathi Medium and Semi-English Medium, both included. Print only 16 pages. A4 PDF, phone PDF and searchable HTML for each.",
    button: "Get the planner",
    secondary: "See what is inside first",
    disclaimer:
      "Independent guide. Not published by or affiliated with MSBSHSE. Verify dates with your school and your Hall Ticket.",
  },
  mr: {
    heading: "15 मार्चपर्यंतचा प्रत्येक अभ्यासाचा दिवस, आधीच ठरलेला",
    body: "दहावी 2027 प्लॅनर, 52 पाने, त्यातली फक्त 16 पाने प्रिंट करायची. मराठी माध्यम आणि Semi-English माध्यम, दोन्ही आवृत्त्यांत A4 PDF, फोन PDF आणि शोधता येणारी HTML फाइल.",
    button: "प्लॅनर घ्या",
    secondary: "आधी आतले पाहा",
    disclaimer:
      "स्वतंत्र मार्गदर्शक. MSBSHSE चे अधिकृत प्रकाशन नाही, त्यांच्याशी संलग्न नाही. अंतिम तारखा शाळेचे छापील वेळापत्रक आणि हॉल तिकिट यांच्याशी पडताळून पाहा.",
  },
} as const;

function formatUpdated(iso: string, lang: "en" | "mr"): string {
  const [y, m, d] = iso.split("-").map(Number);
  const en = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const mr = ["जानेवारी", "फेब्रुवारी", "मार्च", "एप्रिल", "मे", "जून", "जुलै", "ऑगस्ट", "सप्टेंबर", "ऑक्टोबर", "नोव्हेंबर", "डिसेंबर"];
  return `${d} ${(lang === "mr" ? mr : en)[m - 1]} ${y}`;
}

/**
 * Shared frame for the five guide pages (Section C.0 of SEO_STRATEGY_AND_IMPLEMENTATION.md):
 * breadcrumb, H1, answer-first summary, body, FAQ, bottom CTA, related guides, disclaimer, JSON-LD and the phone sticky bar.
 * The mid-page CTA is placed by each page inside `children`, directly after its first free value block.
 */
export function GuidePage({
  path,
  summary,
  children,
  updatedNote,
  ctaNote,
}: {
  path: string;
  summary: ReactNode;
  children: ReactNode;
  /** Text after the "Last updated" date, for example what the dates were checked against. */
  updatedNote?: string;
  /** Short line under the bottom CTA body, for example what the planner does not include. */
  ctaNote?: string;
}) {
  const route: RouteDef = getRoute(path);
  const lang = route.lang;
  const faqs = FAQS[path];
  if (!faqs) throw new Error(`No FAQ entries for ${path}`);
  const b = BOTTOM[lang];
  return (
    <main lang={lang} className="flex-1 pb-24 md:pb-10">
      <JsonLd data={graph(articleNode(route), breadcrumbNode(route), faqNode(faqs, lang))} />
      <article className="mx-auto w-full max-w-3xl px-5 py-6 sm:py-10">
        <Breadcrumbs route={route} />
        <h1 className="mt-5 font-display text-[2rem] font-bold leading-[1.2] tracking-[-0.01em] text-ink-900 text-balance sm:text-[2.6rem]">{route.h1}</h1>
        <p className="mt-5 max-w-[68ch] text-[1.1875rem] font-medium leading-relaxed text-ink-900">{summary}</p>
        <p className="mt-3 text-[0.9375rem] text-ink/70">
          {lang === "mr" ? "शेवटचे अपडेट" : "Last updated"}: <time dateTime={route.modified}>{formatUpdated(route.modified, lang)}</time>
          {updatedNote ? ` · ${updatedNote}` : ""}
        </p>

        {children}

        <FaqList items={faqs} lang={lang} />

        <GuideCta
          guide={path}
          position="bottom"
          href="/checkout/"
          heading={b.heading}
          body={b.body}
          button={b.button}
          lang={lang}
          showPrice
          note={ctaNote}
          secondary={{ href: "/", label: b.secondary }}
        />

        <RelatedGuides currentPath={path} lang={lang} />

        <p className="mt-10 rounded-[10px] border border-ink-900/15 bg-sheet p-4 text-[0.9375rem] leading-relaxed text-ink/80">{b.disclaimer}</p>
      </article>
      <StickyGuideCta guide={path} lang={lang} />
    </main>
  );
}
