"use client";

import type { ReactNode } from "react";
import { useT } from "./i18n";

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-4 sm:px-6 ${className}`}>{children}</div>;
}

/** Section surfaces alternate between warm ivory, white and deep navy to break up the page. */
const TONES = {
  paper: { bg: "bg-paper", eyebrow: "text-saffron-ink", title: "text-navy", intro: "text-muted" },
  white: { bg: "bg-white", eyebrow: "text-saffron-ink", title: "text-navy", intro: "text-muted" },
  navy: { bg: "bg-navy", eyebrow: "text-amber-300", title: "text-white", intro: "text-white/80" },
} as const;

export type Tone = keyof typeof TONES;

export function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
  tone = "paper",
  className = "",
}: {
  id?: string;
  eyebrow?: string;
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  const c = TONES[tone];
  return (
    <section id={id} className={`py-12 md:py-16 ${c.bg} ${className}`}>
      <Container>
        <div className="mb-7 max-w-3xl md:mb-10">
          {eyebrow && <p className={`mb-2 text-xs font-bold uppercase tracking-[0.14em] ${c.eyebrow}`}>{eyebrow}</p>}
          <h2 className={`text-2xl font-extrabold leading-tight md:text-4xl ${c.title}`}>{title}</h2>
          {intro && <p className={`mt-3 text-base leading-relaxed md:text-lg ${c.intro}`}>{intro}</p>}
        </div>
        {children}
      </Container>
    </section>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-2xl border border-line bg-white p-6 shadow-[0_1px_2px_rgba(16,42,76,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-12px_rgba(16,42,76,0.2)] ${className}`}
    >
      {children}
    </div>
  );
}

export function Check({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <svg aria-hidden viewBox="0 0 20 20" className="mt-1.5 h-4 w-4 shrink-0 text-saffron" fill="currentColor">
        <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z" />
      </svg>
      <span>{children}</span>
    </li>
  );
}

/** Product artwork. Never cropped: the container matches the image aspect ratio and the image is object-contain. */
export function CoverImage({ priority = false }: { priority?: boolean }) {
  const t = useT();
  return (
    <div className="mx-auto aspect-[9/16] w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_60px_-24px_rgba(16,42,76,0.35)] md:aspect-[16/9] md:max-w-none">
      <picture>
        <source media="(min-width: 768px)" srcSet="/cover-laptop.webp" width={2752} height={1536} />
        <img
          src="/cover-mobile.webp"
          alt={t(
            "SSC 2027 Marathi Study Planner shown as an A4 print PDF, phone PDF and searchable HTML companion",
            "SSC 2027 मराठी अभ्यास प्लॅनर: A4 प्रिंट PDF, फोन PDF आणि शोधता येणारा HTML साथीदार",
          )}
          className="h-full w-full object-contain"
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
        />
      </picture>
    </div>
  );
}
