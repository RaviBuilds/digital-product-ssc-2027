import type { ApiErrorBody, CreateOrderResponse, PaymentCallbackResponse, VerifyPaymentResponse } from "@phixl/shared-types";
import { API_BASE_URL, PRODUCT_SLUG } from "@/lib/config";

/**
 * Razorpay Standard Checkout (phone-first, no pre-payment OTP).
 *
 * - The browser never sends an amount. The Worker prices the order from D1 and returns the
 *   Razorpay order id, which is the only thing Checkout needs to charge the right amount.
 * - Card and UPI details are entered inside Razorpay's own checkout window, never on this site.
 * - The callback Razorpay hands back is forwarded to the Worker as an unverified claim, then the Worker is asked to
 *   verify it (POST /v1/payments/verify: signature plus an authenticated Razorpay read). This code never treats the
 *   browser callback as proof of payment; only the server's answer, and later the order status, decide what is shown.
 */

export type OrderErrorCode =
  | "terms_not_accepted"
  | "invalid_request"
  | "idempotency_conflict"
  | "order_not_payable"
  | "release_unavailable"
  | "product_not_found"
  | "rate_limited"
  | "payment_provider_error"
  | "payment_provider_timeout"
  | "server_misconfigured"
  | "network"
  | "unknown";

export class OrderError extends Error {
  constructor(
    readonly code: OrderErrorCode,
    message: string,
    readonly orderReference?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

const KNOWN: ReadonlySet<string> = new Set<OrderErrorCode>([
  "terms_not_accepted",
  "invalid_request",
  "idempotency_conflict",
  "order_not_payable",
  "release_unavailable",
  "product_not_found",
  "rate_limited",
  "payment_provider_error",
  "payment_provider_timeout",
  "server_misconfigured",
]);

const REQUEST_TIMEOUT_MS = 20_000;

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new OrderError("network", "We could not reach the store. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) return (await res.json()) as T;

  let parsed: ApiErrorBody | null = null;
  try {
    parsed = (await res.json()) as ApiErrorBody;
  } catch {
    // fall through
  }
  const code = parsed?.error?.code ?? "";
  const details = (parsed?.error?.details ?? {}) as { orderReference?: string; retryAfterSeconds?: number };
  throw new OrderError(
    KNOWN.has(code) ? (code as OrderErrorCode) : "unknown",
    parsed?.error?.message ?? `Something went wrong (error ${res.status}). Please try again.`,
    details.orderReference,
    details.retryAfterSeconds,
  );
}

/**
 * Asks the Worker to create (or, on retry with the same key, return) the order. No amount is sent. `phone` is the normalised
 * `+91XXXXXXXXXX`; `email` is optional and omitted when empty.
 */
export function createOrder(args: {
  phone: string;
  email?: string;
  acceptedTerms: boolean;
  idempotencyKey: string;
}): Promise<CreateOrderResponse> {
  return postJson<CreateOrderResponse>("/v1/orders", {
    productSlug: PRODUCT_SLUG,
    phone: args.phone,
    ...(args.email ? { email: args.email } : {}),
    acceptedTerms: args.acceptedTerms,
    idempotencyKey: args.idempotencyKey,
  });
}

export interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", cb: (response: unknown) => void): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
let scriptPromise: Promise<void> | null = null;

/** Loads the official Razorpay script once. Rejects (and allows a retry) if it is blocked or offline. */
export function loadCheckoutScript(): Promise<void> {
  if (typeof window !== "undefined" && window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.async = true;
    const timer = setTimeout(() => fail(), 15_000);
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      scriptPromise = null;
      reject(new OrderError("network", "The secure payment window could not be loaded. Check your connection or ad blocker and try again."));
    };
    script.onload = () => {
      clearTimeout(timer);
      if (window.Razorpay) resolve();
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export interface CheckoutHandlers {
  /** Razorpay returned from a payment. This is a claim, not confirmation. */
  onReturned(response: RazorpaySuccess): void;
  /** The customer closed the window without completing payment. */
  onDismiss(): void;
  /** A payment attempt failed inside the window. The customer may retry there. */
  onAttemptFailed(): void;
}

/**
 * Opens Razorpay's own checkout window. The key id comes from the Worker, which only returns a key that matches its mode
 * (rzp_test_ in Test Mode anywhere, rzp_live_ only on the production Worker). This is a last sanity check that it is a Razorpay key id.
 */
export function openCheckout(order: CreateOrderResponse, productDescription: string, handlers: CheckoutHandlers): void {
  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(order.keyId)) {
    throw new OrderError("server_misconfigured", "Payments are not available right now.");
  }
  if (!window.Razorpay) throw new OrderError("network", "The secure payment window is not available. Please try again.");
  const rzp = new window.Razorpay({
    key: order.keyId, // public Key ID only
    order_id: order.razorpayOrderId,
    amount: order.amountPaise,
    currency: order.currency,
    name: "PHIXL",
    description: productDescription || order.productName,
    // The buyer's mobile number (always) and email (only if they gave one) are pre-filled but stay editable inside Razorpay's window.
    prefill: { contact: order.phone, ...(order.email ? { email: order.email } : {}) },
    theme: { color: "#C4006B" },
    modal: { confirm_close: true, ondismiss: handlers.onDismiss },
    handler: (response: RazorpaySuccess) => handlers.onReturned(response),
  });
  rzp.on("payment.failed", () => handlers.onAttemptFailed());
  rzp.open();
}

/**
 * Sends the returned fields to the Worker, retrying a few times on network failure.
 * Resolves true when the Worker recorded them. The Worker marks the order "pending verification".
 */
export async function forwardCallback(orderReference: string, r: RazorpaySuccess): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await postJson<PaymentCallbackResponse>("/v1/payments/callback", {
        orderReference,
        razorpayOrderId: r.razorpay_order_id,
        razorpayPaymentId: r.razorpay_payment_id,
        razorpaySignature: r.razorpay_signature,
      });
      return res.received === true;
    } catch (err) {
      // A definite answer from the server (not a network problem) will not change on retry.
      if (!(err instanceof OrderError) || err.code !== "network") return false;
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
  return false;
}


/** What the server concluded when asked to verify the payment the browser reported. */
export type VerifyOutcome =
  | { kind: "paid"; /** The long-lived recovery token for /success/?order=...&token=... (absent only if the Worker could not sign one). */ orderToken?: string }
  /** Signature valid but Razorpay has not reported the payment as captured yet (HTTP 202). Keep checking. */
  | { kind: "pending" }
  /** Razorpay says this attempt failed (HTTP 402). */
  | { kind: "failed" }
  /** The signature or the order/payment pairing is wrong (HTTP 400/409). Never retried. */
  | { kind: "invalid" }
  /** The server could not reach Razorpay, timed out or is busy (HTTP 5xx, 429, network). Retryable. */
  | { kind: "unavailable"; retryAfterSeconds?: number };

/** One call to POST /v1/payments/verify. The result is the server's, never inferred from the browser callback. */
export async function verifyPayment(orderReference: string, r: RazorpaySuccess): Promise<VerifyOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/v1/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        orderReference,
        razorpayOrderId: r.razorpay_order_id,
        razorpayPaymentId: r.razorpay_payment_id,
        razorpaySignature: r.razorpay_signature,
      }),
      signal: controller.signal,
    });
  } catch {
    return { kind: "unavailable" }; // network error or our own timeout
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 200) {
    const body = (await res.json().catch(() => null)) as VerifyPaymentResponse | null;
    return body?.status === "paid" ? { kind: "paid", ...(body.orderToken ? { orderToken: body.orderToken } : {}) } : { kind: "pending" };
  }
  if (res.status === 202) return { kind: "pending" };
  if (res.status === 402) return { kind: "failed" };
  if (res.status === 400 || res.status === 404 || res.status === 409) return { kind: "invalid" };
  const retry = Number.parseInt(res.headers.get("Retry-After") ?? "", 10);
  return { kind: "unavailable", retryAfterSeconds: Number.isFinite(retry) ? retry : undefined };
}

/**
 * Verifies with a few spaced retries for outcomes that can still become "paid" (pending, unavailable). Stops at once on a
 * definite answer. Whatever it returns, the order status page keeps checking, and the webhook is an independent path.
 */
export async function verifyWithRetry(orderReference: string, r: RazorpaySuccess, attempts = 3): Promise<VerifyOutcome> {
  let last: VerifyOutcome = { kind: "unavailable" };
  for (let i = 0; i < attempts; i++) {
    last = await verifyPayment(orderReference, r);
    if (last.kind === "paid" || last.kind === "failed" || last.kind === "invalid") return last;
    const wait = Math.min(last.kind === "unavailable" && last.retryAfterSeconds ? last.retryAfterSeconds : 3 * (i + 1), 10);
    if (i < attempts - 1) await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
  return last;
}