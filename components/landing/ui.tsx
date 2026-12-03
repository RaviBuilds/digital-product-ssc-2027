"use client";

import type { ReactNode } from "react";
import { useLang, useT } from "./i18n";

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Devanagari digits in Marathi mode. Used for decorative numbering only; facts and prices keep 0–9. */
export function useNumeral() {
  const lang = useLang();
  return (value: string | number) =>
    lang === "mr" ? String(value).replace(/\d/g, (d) => DEVANAGARI_DIGITS[Number(d)]) : String(value);
}

const TONES = {
  cream: { bg: "bg-cream grain", kicker: "text-saffron-deep", title: "text-ink-900", intro: "text-ink" },
  sheet: { bg: "bg-sheet", kicker: "text-saffron-deep", title: "text-ink-900", intro: "text-ink" },
  navy: { bg: "bg-ink-900 grain-dark text-cream", kicker: "text-marigold", title: "text-cream", intro: "text-cream/80" },
} as const;

export type Tone = keyof typeof TONES;

/**
 * Editorial section: a numbered kicker in the left margin, the title across the remaining columns.
 * `indent` lines the content up under the title on wide screens.
 */
export function Section({
  id,
  index,
  kicker,
  title,
  intro,
  children,
  tone = "cream",
  indent = false,
  className = "",
}: {
  id?: string;
  index?: number;
  kicker: string;
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  tone?: Tone;
  indent?: boolean;
  className?: string;
}) {
  const c = TONES[tone];
  const num = useNumeral();
  const titleId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={titleId} className={`relative py-16 md:py-24 ${c.bg} ${className}`}>
      <Container>
        <header className="mb-9 grid gap-3 md:mb-14 md:grid-cols-12 md:gap-8">
          <p className={`flex items-center gap-3 self-start text-sm font-bold leading-none md:col-span-3 md:pt-[1.1rem] ${c.kicker}`}>
            {index != null && <span className="font-display text-base tabular-nums">{num(String(index).padStart(2, "0"))}</span>}
            <span aria-hidden className="h-px w-8 bg-current opacity-50" />
            <span className="leading-normal">{kicker}</span>
          </p>
          <div className="md:col-span-9">
            <h2
              id={titleId}
              className={`font-display text-[2rem] font-semibold leading-[1.2] tracking-[-0.01em] text-balance sm:text-[2.6rem] md:text-5xl md:leading-[1.15] ${c.title}`}
            >
              {title}
            </h2>
            {intro && <p className={`mt-4 max-w-2xl text-[1.0625rem] leading-relaxed md:text-lg ${c.intro}`}>{intro}</p>}
          </div>
        </header>
        {indent ? (
          <div className="md:grid md:grid-cols-12 md:gap-8">
            <div className="md:col-span-9 md:col-start-4">{children}</div>
          </div>
        ) : (
          children
        )}
      </Container>
    </section>
  );
}

/** Hand-drawn tick, as if ticked with a ballpoint. */
export function Tick({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={`h-5 w-5 shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.6 13.4c1.8 1.2 3.4 2.9 4.7 5.2C11 12.4 15 7.5 20.6 3.8" />
    </svg>
  );
}

/** Price with a small raised rupee sign, the way it is set on printed price tags. */
export function PriceTag({ price, className = "" }: { price: string; className?: string }) {
  const hasRupee = price.startsWith("₹");
  return (
    <span className={`inline-flex items-start font-display font-bold leading-none tabular-nums ${className}`}>
      {hasRupee && <span className="-mr-[0.04em] mt-[0.16em] font-body text-[0.48em] font-bold">₹</span>}
      <span>{hasRupee ? price.slice(1) : price}</span>
    </span>
  );
}

export function AiLabel({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <span className={`text-[11px] font-medium leading-tight ${className}`}>
      {t("AI-generated ad scene", "AI-निर्मित जाहिरात दृश्य")}
    </span>
  );
}
