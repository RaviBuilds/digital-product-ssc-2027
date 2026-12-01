"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useT } from "./i18n";

const variants = {
  primary:
    "bg-magenta text-white shadow-sm hover:bg-magenta-dark hover:shadow-md focus-visible:outline-navy",
  secondary: "border border-navy bg-white text-navy hover:bg-navy hover:text-white",
  onDark: "bg-white text-magenta-dark shadow-sm hover:bg-saffron-soft focus-visible:outline-white",
  /** Quiet navy button for the navbar so it never competes with the hero CTA. */
  navy: "bg-navy text-white hover:bg-navy-soft focus-visible:outline-navy",
} as const;

const sizes = {
  xs: "min-h-9 px-3.5 text-sm",
  sm: "min-h-10 px-4 text-sm",
  md: "min-h-12 px-6 text-base",
  lg: "min-h-14 px-8 text-lg",
} as const;

/** Every Buy Now on the page goes to the existing checkout route. */
export function BuyButton({
  children,
  variant = "primary",
  size = "md",
  className = "",
}: {
  children?: ReactNode;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const t = useT();
  return (
    <Link
      href="/checkout/"
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition duration-200 hover:-translate-y-0.5 ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children ?? t("Buy Now", "आत्ताच खरेदी करा")}
    </Link>
  );
}
