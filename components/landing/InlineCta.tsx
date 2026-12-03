"use client";

import { BuyButton } from "./BuyButton";
import { useT } from "./i18n";
import { useLivePrice } from "./ProductContext";

/** A quiet buy line between sections, for visitors who have seen enough. */
export function InlineCta({ note, tone = "light", className = "" }: { note: string; tone?: "light" | "dark"; className?: string }) {
  const t = useT();
  const price = useLivePrice();
  const dark = tone === "dark";
  return (
    <div
      className={`flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between ${
        dark ? "border-cream/15" : "border-ink-900/15"
      } ${className}`}
    >
      <p className={`font-hand text-xl leading-snug ${dark ? "text-cream/85" : "text-ink-900/80"}`}>{note}</p>
      <BuyButton variant={dark ? "onDark" : "primary"} arrow className="w-full sm:w-auto">
        {price ? t(`Get the planner · ${price}`, `प्लॅनर घ्या · ${price}`) : t("Get the planner", "प्लॅनर घ्या")}
      </BuyButton>
    </div>
  );
}
