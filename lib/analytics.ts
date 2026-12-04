/**
 * Google Tag for the storefront. Loaded only in production builds that are not staging (the same gating as the Meta Pixel),
 * and only when NEXT_PUBLIC_GA_ID holds a valid ID, so test traffic never reaches the analytics property.
 *
 * Two ID kinds are supported and detected from the prefix:
 *  - `GTM-XXXXXXX`  a Google Tag Manager container, loaded with gtm.js
 *  - `G-XXXXXXXXXX` a GA4 measurement ID, loaded with gtag/js
 *
 * No email or other personal data is sent. Only page views (as configured in the tag) and the guide button clicks.
 */
const RAW_ID = process.env.NEXT_PUBLIC_GA_ID?.trim() ?? "";
const VALID_ID = /^(GTM|G)-[A-Z0-9]{4,20}$/;

export const GA_ID =
  process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_ENV !== "staging" && VALID_ID.test(RAW_ID) ? RAW_ID : "";

export type GaKind = "gtm" | "ga4" | null;

export const GA_KIND: GaKind = GA_ID.startsWith("GTM-") ? "gtm" : GA_ID.startsWith("G-") ? "ga4" : null;

/**
 * Inline script that sets up `dataLayer` and `gtag`, then loads the right library asynchronously.
 * `id` is validated by VALID_ID above, so interpolating it into the script is safe.
 */
export function googleTagBaseCode(id: string): string {
  const setup = "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());";
  const load = (src: string) => `var s=document.createElement('script');s.async=true;s.src='${src}';document.head.appendChild(s);`;
  if (id.startsWith("GTM-")) {
    // gtm.start and the gtm.js event are what the standard GTM snippet pushes; GTM triggers such as "Page View" rely on them.
    return `${setup}dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});${load(`https://www.googletagmanager.com/gtm.js?id=${id}`)}`;
  }
  return `${setup}gtag('config','${id}');${load(`https://www.googletagmanager.com/gtag/js?id=${id}`)}`;
}

type Gtag = (...args: unknown[]) => void;

/** Sends a Google tag event. A no-op when the tag is off or blocked by the browser. */
export function trackGaEvent(event: string, params?: Record<string, unknown>): void {
  if (!GA_ID || typeof window === "undefined") return;
  const gtag = (window as Window & { gtag?: Gtag }).gtag;
  try {
    gtag?.("event", event, params ?? {});
  } catch {
    // A tracking failure must never break navigation.
  }
}
