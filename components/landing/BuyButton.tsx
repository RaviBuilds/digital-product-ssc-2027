"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useT } from "./i18n";

const variants = {
  /** Rani pink with a pressed bottom edge, so the main action reads as something you can push. */
  primary:
    "bg-rani text-white shadow-[inset_0_-3px_0_rgba(0,0,0,0.22),0_10px_24px_-12px_rgba(196,0,107,0.7)] hover:bg-rani-dark focus-visible:outline-ink-900",
  secondary: "border-2 border-ink-900 bg-transparent text-ink-900 hover:bg-ink-900 hover:text-cream",
  onDark:
    "bg-rani text-white shadow-[inset_0_-3px_0_rgba(0,0,0,0.25),0_10px_30px_-10px_rgba(196,0,107,0.8)] hover:bg-rani-dark focus-visible:outline-white",
  /** Quiet ink button for the navbar so it never competes with the hero CTA. */
  navy: "bg-ink-900 text-cream hover:bg-navy-soft focus-visible:outline-ink-900",
} as const;

const sizes = {
  xs: "min-h-9 px-3.5 text-sm",
  sm: "min-h-11 px-4 text-[0.9375rem]",
  md: "min-h-12 px-6 text-base",
  lg: "min-h-14 px-7 text-lg",
} as const;

function Arrow() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10h11M11 5.5 15.5 10 11 14.5" />
    </svg>
  );
}

/** Every Buy Now on the page goes to the existing checkout route. */
export function BuyButton({
  children,
  variant = "primary",
  size = "md",
  arrow = false,
  className = "",
}: {
  children?: ReactNode;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  arrow?: boolean;
  className?: string;
}) {
  const t = useT();
  return (
    <Link
      href="/checkout/"
      className={`group inline-flex items-center justify-center gap-2.5 whitespace-nowrap rounded-[14px] font-body font-bold leading-none transition duration-200 active:translate-y-px ${variants[variant]} ${sizes[size]} ${className}`}
    >
      <span className="pt-0.5">{children ?? t("Buy Now", "आत्ताच खरेदी करा")}</span>
      {arrow && <Arrow />}
    </Link>
  );
}
