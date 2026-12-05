/**
 * Types shared by the Next.js storefront and the commerce Worker.
 * Type-only module: it must never contain runtime values or secrets.
 */

export type CurrencyCode = "INR";

export type OrderStatus =
  | "created"
  | "pending"
  | "paid"
  | "failed"
  | "refunded";

/** A downloadable file belonging to one product release. R2 keys live in product-catalog/src/storage.ts (server only). */
export interface ProductAsset {
  /** URL-safe identifier used in /v1/download/:token/:assetSlug */
  slug: string;
  label: string;
  fileName: string;
  contentType: string;
  /**
   * Which edition of a bundle the file belongs to: "mr" = Marathi Medium, "semi" = Semi-English Medium.
   * Omitted for single-edition products. Storage and the D1 schema do not need it: by convention the asset slug of a
   * "semi" file ends in "-semi", and the Worker and storefront group downloads by that suffix.
   */
  edition?: "mr" | "semi";
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface PlaceholderPreview {
  id: string;
  caption: string;
  /** Previews stay placeholders until the final planner PDFs are approved. */
  placeholder: true;
}

export interface Testimonial {
  quote: string;
  author: string;
}

export interface LandingConfig {
  eyebrow: string;
  headline: string;
  promise: string;
  coverAlt: string;
  included: string[];
  formats: { title: string; description: string }[];
  previews: PlaceholderPreview[];
  howToUse: string[];
  whoShouldBuy: string[];
  /** Must clearly state which buyers get pre-filled vs blank pages. */
  languagePathDisclosure: string;
  faq: FaqItem[];
  /** Rendered only when non-empty. Never fabricate entries. */
  testimonials: Testimonial[];
  disclaimer: string;
}

export interface EmailConfig {
  fromAddress: string;
  replyTo: string;
  subjectPrefix: string;
  supportEmail: string;
}

export interface SeoConfig {
  title: string;
  description: string;
}

/** Full catalogue record (server view). */
export interface Product {
  id: string;
  slug: string;
  /** Hostname that is allowed to sell this product, e.g. ssc.phixl.online */
  domain: string;
  name: string;
  description: string;
  pricePaise: number;
  currency: CurrencyCode;
  active: boolean;
  currentRelease: string;
  landing: LandingConfig;
  assets: ProductAsset[];
  email: EmailConfig;
  seo: SeoConfig;
}

/** Asset view that is safe to send to a browser (no storage keys). */
export interface PublicAsset {
  slug: string;
  label: string;
  fileName: string;
}

/** Product view returned by GET /v1/products/:slug. */
export interface PublicProduct {
  id: string;
  slug: string;
  domain: string;
  name: string;
  description: string;
  pricePaise: number;
  currency: CurrencyCode;
  currentRelease: string;
  assets: PublicAsset[];
  supportEmail: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/**
 * Where an order is in its journey from payment to delivered files. Returned by GET /v1/orders/:reference/status.
 *   payment_pending         the browser callback arrived (or the order is open) but the server has not confirmed capture
 *   payment_failed          Razorpay reported a failed attempt; the customer may retry on the same order
 *   payment_verified        capture confirmed by the server; fulfilment has not started yet
 *   fulfilment_processing   fulfilment is running or waiting to retry; no download is available yet
 *   fulfilment_ready        download links are available (the email may still be sending or retrying)
 *   fulfilment_delayed      fulfilment failed permanently; the order is paid, support must act
 *   fulfilment_unavailable  the order is paid but its release cannot be delivered (for example a draft release)
 *   refunded                the order was fully refunded; downloads are revoked
 */
export type OrderStage =
  | "payment_pending"
  | "payment_failed"
  | "payment_verified"
  | "fulfilment_processing"
  | "fulfilment_ready"
  | "fulfilment_delayed"
  | "fulfilment_unavailable"
  | "refunded";

export type EmailDeliveryStatus = "queued" | "sending" | "retrying" | "sent" | "failed";

/** A file the customer may download. `url` carries the secret download token; it is shown only to the holder of the status token. */
export interface DownloadLink {
  slug: string;
  label: string;
  fileName: string;
  contentType: string;
  url: string;
}

/**
 * GET /v1/orders/:orderReference/status. Authorised by `Authorization: Bearer <order status token>`; the order
 * reference alone is never enough. It never contains internal ids, payment secrets or raw provider data. The buyer's own email and
 * phone are returned, but only to a holder of a valid token for that order.
 */
export interface OrderStatusResponse {
  orderReference: string;
  productName: string;
  productSlug: string;
  stage: OrderStage;
  /** True when polling can stop: the answer will not change without outside action. */
  terminal: boolean;
  /** Suggested wait before the next poll when `terminal` is false. */
  pollAfterSeconds?: number;
  /** Present only when the buyer gave an email. */
  email?: { status: EmailDeliveryStatus };
  /** Buyer details, returned only to the holder of a valid status or recovery token. "" when not provided. */
  customerEmail?: string;
  customerPhone?: string;
  amountPaise?: number;
  currency?: string;
  /** Release version the order is pinned to, for example "v1.3". */
  release?: string;
  /**
   * Long-lived signed recovery token (valid to 2027-03-31). Present once the order is paid. Build the permanent link as
   * /success/?order=<orderReference>&token=<orderToken>. Opening it mints fresh download links on every visit.
   */
  orderToken?: string;
  /** Present only for `fulfilment_ready`. */
  downloads?: DownloadLink[];
  downloadsExpireAt?: string;
  supportEmail?: string;
}

/** POST /v1/email/send-otp success body. The code itself is never returned. */
export interface SendOtpResponse {
  ok: true;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

/**
 * POST /v1/email/verify-otp success body. `verificationToken` is a random secret the order step
 * must present; the server stores only its hash and checks it again at order creation.
 */
export interface VerifyOtpResponse {
  verified: true;
  verificationToken: string;
  expiresInSeconds: number;
}
/**
 * POST /v1/orders success body. Public checkout information only: the browser never receives a
 * secret, an internal id or any verification data. `amountPaise` is informational; the charge is the
 * amount on the Razorpay order, which the Worker created from the D1 price.
 */
export interface CreateOrderResponse {
  orderReference: string;
  razorpayOrderId: string;
  /** Public Razorpay Key ID (rzp_test_... in Test Mode). Never the key secret. */
  keyId: string;
  amountPaise: number;
  currency: CurrencyCode;
  productName: string;
  /** "" when the buyer gave no email. */
  email: string;
  /** Normalised `+91XXXXXXXXXX`. Used for the Razorpay Checkout prefill. */
  phone: string;
  /**
   * Random capability token for GET /v1/orders/:reference/status. Short lived; the server stores only its hash.
   * Keep it in memory or sessionStorage, never in a URL query string.
   */
  statusToken: string;
}

/** POST /v1/payments/callback success body. Never states that the payment succeeded. */
export interface PaymentCallbackResponse {
  received: true;
  orderReference: string;
  /** Always "pending": this endpoint only records a claim. POST /v1/payments/verify (Phase 2C) is what confirms payment. */
  verification: "pending";
}

/**
 * POST /v1/payments/verify success body (Phase 2C). `status` is "paid" only after the Worker confirmed a
 * captured payment with Razorpay. HTTP 202 with status "pending" means the signature was valid but Razorpay has not
 * (yet) reported the payment as captured, for example because it is only authorized. Poll or retry later.
 */
export interface VerifyPaymentResponse {
  orderReference: string;
  status: "paid" | "pending";
  paymentStatus: string;
  /** Present only when `status` is "paid": the long-lived signed recovery token for /success/?order=<reference>&token=<orderToken>. */
  orderToken?: string;
}
