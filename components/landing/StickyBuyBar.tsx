"use client";

import { useEffect, useState } from "react";
import { BuyButton } from "./BuyButton";
import { useT } from "./i18n";
import { useLivePrice } from "./ProductContext";
import { COVER_IMAGE, IMAGE_ALT } from "@/lib/seo/images";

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
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-ink-900/10 bg-sheet/95 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_-14px_rgba(13,31,58,0.35)] backdrop-blur-md transition-transform duration-300 md:hidden ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
    >
      <div className="mx-auto flex max-w-md items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={COVER_IMAGE.src}
          alt={IMAGE_ALT.cover}
          width={COVER_IMAGE.width}
          height={COVER_IMAGE.height}
          loading="lazy"
          className="h-12 w-10 shrink-0 rounded-[2px] object-cover shadow-sheet ring-1 ring-ink-900/10"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-bold leading-tight text-ink-900">{t("SSC 2027 Planner · Marathi + Semi-English", "दहावी 2027 प्लॅनर · मराठी + Semi-English")}</p>
          <p className="text-[0.8125rem] font-semibold leading-tight text-ink/65">
            {price ? `${price} · ${t("one-time", "एकदाच")}` : t("One-time payment", "एकदाच पेमेंट")}
          </p>
        </div>
        <BuyButton size="sm" arrow>
          {t("Download", "डाउनलोड करा")}
        </BuyButton>
      </div>
    </div>
  );
}
