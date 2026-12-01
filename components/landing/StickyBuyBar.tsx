"use client";

import { useEffect, useState } from "react";
import { BuyButton } from "./BuyButton";
import { useT } from "./i18n";
import { useLivePrice } from "./ProductContext";

/** Mobile-only bar that slides in after the hero Buy button has scrolled out above the viewport. */
export function StickyBuyBar() {
  const t = useT();
  const price = useLivePrice();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById("hero-cta");
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      aria-hidden={!visible}
      inert={!visible}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(16,42,76,0.25)] backdrop-blur transition-transform duration-300 md:hidden ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-navy">{t("SSC 2027 Planner", "SSC 2027 प्लॅनर")}</p>
          {price && <p className="text-sm font-semibold text-ink">{price}</p>}
        </div>
        <BuyButton size="sm">{t("Buy Now", "खरेदी करा")}</BuyButton>
      </div>
    </div>
  );
}
