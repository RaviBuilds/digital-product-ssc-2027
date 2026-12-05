/**
 * Meta Pixel for the storefront. Loaded only in production builds that are not staging, so test traffic never reaches
 * the ad account. No email or other personal data is sent: only page views, the product id and the order amount.
 */
export const META_PIXEL_ID =
  process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_ENV !== "staging"
    ? (process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "1768363301265463")
    : "";

/** Meta's official base code (fbevents.js loader), with init and the first PageView. */
export function metaPixelBaseCode(pixelId: string): string {
  return `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');`;
}

type Fbq = (...args: unknown[]) => void;

/** Sends a standard event. A no-op when the pixel is off or blocked by the browser. */
export function trackPixel(event: string, params?: Record<string, unknown>, options?: { eventID?: string }): void {
  if (!META_PIXEL_ID || typeof window === "undefined") return;
  const fbq = (window as Window & { fbq?: Fbq }).fbq;
  const args: unknown[] = ["track", event];
  if (params || options) args.push(params ?? {});
  if (options) args.push(options);
  try {
    fbq?.(...args);
  } catch {
    // A tracking failure must never break checkout or the order page.
  }
}

/**
 * Sends a custom event (fbq "trackCustom"), for example `GuideCtaClick`. Same gating and error handling as `trackPixel`.
 * Params must not contain personal data.
 */
export function trackCustomPixel(event: string, params?: Record<string, unknown>): void {
  if (!META_PIXEL_ID || typeof window === "undefined") return;
  const fbq = (window as Window & { fbq?: Fbq }).fbq;
  try {
    fbq?.("trackCustom", event, params ?? {});
  } catch {
    // A tracking failure must never break navigation.
  }
}

const PRODUCT_FIELDS = {
  content_name: "SSC 2027 Study Planner: Marathi & Semi-English",
  content_ids: ["ssc-2027"],
  content_type: "product",
  currency: "INR",
} as const;

export function trackInitiateCheckout(pricePaise: number): void {
  trackPixel("InitiateCheckout", { ...PRODUCT_FIELDS, value: pricePaise / 100 });
}

/** Per-order "already sent" flag in localStorage. The older key is still honoured so a Purchase sent before this change is not repeated. */
const purchaseKey = (orderReference: string) => `phixl_pixel_purchase_fired_${orderReference}`;
const legacyPurchaseKey = (orderReference: string) => `phixl:pixel-purchase:${orderReference}`;
const sentThisPage = new Set<string>();

/**
 * Purchase, at most once per order in this browser: a reload or reopening the saved link days later does not count again.
 * The caller must also only call this for a purchase completed in this tab (see OrderSession.fresh); a revisit never counts.
 * `eventID` is the order reference, so Meta can also deduplicate against a future server-side event for the same order.
 */
export function trackPurchaseOnce(orderReference: string, amountPaise: number): void {
  if (!META_PIXEL_ID || sentThisPage.has(orderReference)) return;
  try {
    if (window.localStorage.getItem(purchaseKey(orderReference)) || window.localStorage.getItem(legacyPurchaseKey(orderReference))) return;
  } catch {
    // Storage blocked: the in-page guard still prevents repeats during this visit.
  }
  sentThisPage.add(orderReference);
  trackPixel("Purchase", { ...PRODUCT_FIELDS, value: amountPaise / 100 }, { eventID: orderReference });
  try {
    window.localStorage.setItem(purchaseKey(orderReference), new Date().toISOString());
  } catch {
    // see above
  }
}
