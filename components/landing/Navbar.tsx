"use client";

import Link from "next/link";
import { BuyButton } from "./BuyButton";
import { NAV_LINKS } from "./content";
import { setLang, useLang, useT, type Lang } from "./i18n";
import { useLivePrice } from "./ProductContext";

const OPTIONS: { value: Lang; label: string; aria: string }[] = [
  { value: "mr", label: "मराठी", aria: "मराठी" },
  { value: "en", label: "EN", aria: "English" },
];

/** Segmented मराठी | EN pill. Choice is saved in localStorage and applies instantly to the whole page. */
function LanguageToggle() {
  const lang = useLang();
  return (
    <div role="group" aria-label="Language / भाषा" className="inline-flex rounded-full border border-line bg-white p-0.5">
      {OPTIONS.map((o) => {
        const on = lang === o.value;
        return (
          <button
            key={o.value}
            type="button"
            lang={o.value}
            aria-pressed={on}
            aria-label={o.aria}
            onClick={() => setLang(o.value)}
            className={`min-h-8 rounded-full px-3 text-sm font-semibold leading-relaxed transition ${
              on ? "bg-navy text-white" : "text-navy hover:bg-paper"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Navbar() {
  const t = useT();
  const lang = useLang();
  const price = useLivePrice();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="PHIXL home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={32} height={32} className="h-8 w-8 rounded-lg" />
          <span className="text-base font-extrabold tracking-tight text-navy">PHIXL</span>
          <span aria-hidden className="hidden h-5 w-px bg-line sm:block" />
          <span className="hidden rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-semibold text-navy sm:inline">
            SSC 2027
          </span>
        </Link>
        <nav aria-label="Page sections" className="hidden items-center gap-6 lg:flex">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="text-sm font-medium text-ink transition hover:text-magenta">
              {lang === "mr" ? l.mr : l.en}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageToggle />
          <BuyButton size="xs" variant="navy">
            {price ? `${t("Buy Now", "खरेदी")} · ${price}` : t("Buy Now", "खरेदी करा")}
          </BuyButton>
        </div>
      </div>
    </header>
  );
}
