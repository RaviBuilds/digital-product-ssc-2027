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

/** Segmented मराठी | EN switch. Choice is saved in localStorage and applies instantly to the whole page. */
function LanguageToggle() {
  const lang = useLang();
  return (
    <div role="group" aria-label="Language / भाषा" className="inline-flex rounded-full bg-ink-900/[0.06] p-0.5">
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
            className={`min-h-8 rounded-full px-2.5 text-[0.8125rem] font-bold leading-none transition sm:px-3 ${
              on ? "bg-sheet text-ink-900 shadow-sm" : "text-ink-900/60 hover:text-ink-900"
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
    <header className="sticky top-0 z-40 border-b border-ink-900/10 bg-cream/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:h-16 sm:gap-4 sm:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="PHIXL home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={30} height={30} className="h-[30px] w-[30px] rounded-[8px]" />
          <span className="font-display text-[1.05rem] font-bold tracking-tight text-ink-900">PHIXL</span>
        </Link>
        <nav aria-label="Page sections" className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="text-[0.9375rem] font-semibold text-ink-900/75 transition hover:text-ink-900">
              {lang === "mr" ? l.mr : l.en}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageToggle />
          <BuyButton size="xs" variant="navy">
            {price ? `${t("Buy", "घ्या")} · ${price}` : t("Buy", "घ्या")}
          </BuyButton>
        </div>
      </div>
    </header>
  );
}
