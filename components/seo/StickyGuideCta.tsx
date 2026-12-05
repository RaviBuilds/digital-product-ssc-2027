"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PRODUCT, formatPrice } from "@/lib/config";
import type { RouteLang } from "@/lib/seo/routes";
import { trackGuideCta } from "./GuideCta";

/**
 * Phone-only bottom bar. Hidden until the reader has scrolled 40% of the page, so it never covers the opening answer.
 * Goes straight to checkout; clicks are reported as position "sticky".
 */
export function StickyGuideCta({ guide, lang }: { guide: string; lang: RouteLang }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setVisible(scrollable > 0 && window.scrollY / scrollable >= 0.4);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const price = formatPrice(PRODUCT.pricePaise);
  const label = lang === "mr" ? "मराठी + Semi-English प्लॅनर" : "Marathi + Semi-English planner";
  const button = lang === "mr" ? "प्लॅनर घ्या" : "Get it";

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-ink-900/15 bg-cream/95 px-4 pt-2.5 backdrop-blur-md transition-transform duration-200 md:hidden ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
      style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
        <p className="min-w-0 text-[0.9375rem] font-bold leading-tight text-ink-900">
          {label} <span className="whitespace-nowrap">· {price}</span>
        </p>
        <Link
          href="/checkout/"
          tabIndex={visible ? 0 : -1}
          onClick={() => trackGuideCta(guide, "sticky", "/checkout/")}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-[12px] bg-rani px-5 text-base font-bold leading-none text-white hover:bg-rani-dark"
        >
          {button}
        </Link>
      </div>
    </div>
  );
}
