"use client";

import Link from "next/link";
import { PRODUCT, formatPrice } from "@/lib/config";
import { trackGaEvent } from "@/lib/analytics";
import { trackCustomPixel } from "@/lib/metaPixel";
import type { RouteLang } from "@/lib/seo/routes";
import { TrustStrip } from "./TrustStrip";

export type CtaPosition = "mid" | "bottom" | "sticky";

/** Reports a guide button click to the Meta Pixel (GuideCtaClick) and the Google tag (guide_cta_click). No personal data. */
export function trackGuideCta(guide: string, position: CtaPosition, destination: string): void {
  const params = { guide, position, destination };
  trackCustomPixel("GuideCtaClick", params);
  trackGaEvent("guide_cta_click", params);
}

/**
 * Call to action for a guide page. `mid` sends readers to the sample pages on the home page (#previews);
 * `bottom` sends them straight to checkout, with a quieter link to the home page for readers who want to see more first.
 */
export function GuideCta({
  guide,
  position,
  href,
  heading,
  body,
  button,
  lang,
  showPrice = false,
  note,
  secondary,
}: {
  guide: string;
  position: Exclude<CtaPosition, "sticky">;
  href: string;
  heading: string;
  body: string;
  button: string;
  lang: RouteLang;
  /** Append the live catalogue price to the button label. */
  showPrice?: boolean;
  /** One short extra line under the body, for example what the product does not include. */
  note?: string;
  secondary?: { href: string; label: string; position?: CtaPosition };
}) {
  const label = showPrice ? `${button} · ${formatPrice(PRODUCT.pricePaise)}` : button;
  const editionLine =
    lang === "mr"
      ? `मराठी आणि Semi-English दोन्ही आवृत्त्या समाविष्ट · ${formatPrice(PRODUCT.pricePaise)}`
      : `Marathi & Semi-English editions included · ${formatPrice(PRODUCT.pricePaise)}`;
  const dark = position === "bottom";
  return (
    <section
      aria-label={heading}
      className={`mt-10 rounded-[14px] p-5 sm:p-7 ${dark ? "bg-ink-900 text-cream" : "border-2 border-ink-900 bg-sheet text-ink-900"}`}
    >
      <p className={`font-display text-[1.45rem] font-semibold leading-snug text-balance sm:text-[1.75rem] ${dark ? "text-cream" : "text-ink-900"}`}>{heading}</p>
      <p className={`mt-2 max-w-[60ch] text-[1.0625rem] leading-relaxed ${dark ? "text-cream/85" : "text-ink"}`}>{body}</p>
      <p className={`mt-2 text-[0.9375rem] font-bold ${dark ? "text-marigold" : "text-teal"}`}>{editionLine}</p>
      {note && <p className={`mt-2 text-[0.9375rem] font-semibold ${dark ? "text-marigold" : "text-saffron-deep"}`}>{note}</p>}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Link
          href={href}
          onClick={() => trackGuideCta(guide, position, href)}
          className="group inline-flex min-h-14 items-center justify-center rounded-[14px] bg-rani px-7 text-lg font-bold leading-none text-white shadow-[inset_0_-3px_0_rgba(0,0,0,0.22)] transition hover:bg-rani-dark active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold sm:min-w-[16rem]"
        >
          <span className="pt-0.5">{label}</span>
        </Link>
        {secondary && (
          <Link
            href={secondary.href}
            onClick={() => trackGuideCta(guide, secondary.position ?? position, secondary.href)}
            className={`inline-flex min-h-11 items-center justify-center text-[1rem] font-bold underline decoration-2 underline-offset-4 ${
              dark ? "text-cream decoration-marigold" : "text-ink-900 decoration-marigold"
            }`}
          >
            {secondary.label}
          </Link>
        )}
      </div>
      <TrustStrip lang={lang} tone={dark ? "dark" : "light"} />
    </section>
  );
}
