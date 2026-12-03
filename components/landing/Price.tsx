"use client";

import { useT } from "./i18n";
import { useStore } from "./ProductContext";
import { formatPrice } from "@/lib/config";
import { PriceTag } from "./ui";

/** 30 Nov 2026 to 15 Mar 2027, both days included. */
export const PLAN_DAYS = 106;

/**
 * Live price from the commerce API, a skeleton while loading, or a calm retry. The per-day stamp is shown
 * only when the live price really is under ₹1 a day across the plan.
 */
export function PriceBlock({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  const store = useStore();
  const t = useT();
  const dark = tone === "dark";

  if (store.status === "loading") {
    return (
      <div className={className}>
        <div
          aria-busy="true"
          aria-label={t("Loading price", "किंमत लोड होत आहे")}
          className={`h-14 w-28 animate-pulse rounded-lg ${dark ? "bg-cream/15" : "bg-ink-900/10"}`}
        />
      </div>
    );
  }

  if (store.status === "error") {
    return (
      <div role="status" className={className}>
        <p className={`text-lg font-bold ${dark ? "text-cream" : "text-ink-900"}`}>{t("Price unavailable", "किंमत उपलब्ध नाही")}</p>
        <button
          type="button"
          onClick={store.retry}
          className={`mt-2 min-h-10 rounded-lg border px-3 text-sm font-bold transition ${
            dark ? "border-cream/40 text-cream hover:bg-cream/10" : "border-ink-900/30 text-ink-900 hover:bg-ink-900/5"
          }`}
        >
          {t("Retry connection", "पुन्हा प्रयत्न करा")}
        </button>
      </div>
    );
  }

  const paise = store.product.pricePaise;
  const underRupeeADay = paise / PLAN_DAYS < 100;
  return (
    <div className={className}>
      <PriceTag price={formatPrice(paise)} className={`text-[3.4rem] sm:text-[4rem] ${dark ? "text-cream" : "text-ink-900"}`} />
      {underRupeeADay && (
        <p className="mt-2">
          <span
            className={`inline-block -rotate-[4deg] rounded-[5px] border-2 px-1.5 pb-[3px] pt-1 text-[0.75rem] font-extrabold leading-none ${
              dark ? "border-marigold text-marigold" : "border-rani text-rani"
            }`}
          >
            {t("Under ₹1 a day", "दिवसाला ₹1 पेक्षा कमी")}
          </span>
        </p>
      )}
      <p className={`mt-2 text-[0.8125rem] font-semibold leading-snug ${dark ? "text-cream/75" : "text-ink/70"}`}>
        {t("One-time payment · no subscription", "एकदाच पेमेंट · सबस्क्रिप्शन नाही")}
      </p>
    </div>
  );
}
