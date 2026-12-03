/**
 * Minimal Razorpay Orders API client (Test Mode only). Runs in the Worker; the key secret never leaves it.
 *
 * - Basic auth with RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET.
 * - Every call has a timeout. A timeout means "the order may or may not exist", so callers must
 *   reconcile by receipt (see findOrderByReceipt) instead of assuming failure.
 * - Responses are schema-validated before anything is used or stored.
 * - Errors carry only a kind, an HTTP status and Razorpay's error code. Never credentials,
 *   request bodies or customer data.
 */
import { z } from "zod";
import type { GatewayOrder, GatewayPayment } from "./paymentCore";

const API = "https://api.razorpay.com/v1";
export const RAZORPAY_TIMEOUT_MS = 10_000;

export type RazorpayErrorKind = "timeout" | "network" | "api" | "invalid_response";

export class RazorpayError extends Error {
  constructor(
    readonly kind: RazorpayErrorKind,
    readonly status: number | null = null,
    readonly providerCode: string | null = null,
  ) {
    super(`Razorpay ${kind}${status ? ` (${status})` : ""}${providerCode ? ` ${providerCode}` : ""}`);
  }
}

export interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
}

const orderSchema = z.object({
  id: z.string().regex(/^order_[A-Za-z0-9]+$/),
  amount: z.number().int().positive(),
  currency: z.string(),
  receipt: z.string().nullable().optional(),
  status: z.string(),
});
export type RazorpayOrder = z.infer<typeof orderSchema>;

/** Razorpay payment entity, as returned by GET /payments/:id and inside webhook payloads. Only the fields we use. */
export const paymentEntitySchema = z.object({
  id: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  order_id: z.string().regex(/^order_[A-Za-z0-9]+$/).nullish().transform((v) => v ?? null),
  amount: z.number().int().nonnegative(),
  currency: z.string(),
  status: z.string(),
  captured: z.boolean(),
  method: z.string().nullish().transform((v) => v ?? null),
  amount_refunded: z.number().int().nonnegative().nullish().transform((v) => v ?? 0),
  error_code: z.string().nullish().transform((v) => v || null),
  error_description: z.string().nullish().transform((v) => v || null),
  created_at: z.number().int().nullish().transform((v) => v ?? null),
}) satisfies z.ZodType<GatewayPayment, unknown>;

/** Razorpay order entity (GET /orders/:id and order.paid payloads). */
export const orderEntitySchema = z.object({
  id: z.string().regex(/^order_[A-Za-z0-9]+$/),
  amount: z.number().int().nonnegative(),
  amount_paid: z.number().int().nonnegative(),
  amount_due: z.number().int().nonnegative(),
  currency: z.string(),
  receipt: z.string().nullish().transform((v) => v ?? null),
  status: z.string(),
}) satisfies z.ZodType<GatewayOrder, unknown>;

export const refundEntitySchema = z.object({
  id: z.string().regex(/^rfnd_[A-Za-z0-9]+$/),
  payment_id: z.string().regex(/^pay_[A-Za-z0-9]+$/),
  amount: z.number().int().positive(),
  currency: z.string(),
  status: z.string(),
});

const orderListSchema = z.object({ items: z.array(orderSchema) });
const errorSchema = z.object({ error: z.object({ code: z.string().max(64).optional() }) });

/** Test Mode only. Live keys are refused before any request is made. */
export function assertTestMode(mode: string | undefined, creds: Partial<RazorpayCredentials>): RazorpayCredentials | null {
  if (mode !== "test") return null;
  if (!creds.keyId || !/^rzp_test_[A-Za-z0-9]+$/.test(creds.keyId)) return null;
  if (!creds.keySecret) return null;
  return { keyId: creds.keyId, keySecret: creds.keySecret };
}

/**
 * Which Razorpay mode this deployment may use, and with which credentials. Test Mode is allowed everywhere (rzp_test_ key).
 * Live Mode is allowed ONLY on the production Worker (ENVIRONMENT=production) with an rzp_live_ key. Local development and
 * staging can therefore never reach Live Razorpay, whatever RAZORPAY_MODE or keys they are given, and a mode/key mismatch
 * (live mode with a test key, test mode with a live key) is refused before any request is made.
 */
export function resolveRazorpayCredentials(
  deployment: { RAZORPAY_MODE?: string; ENVIRONMENT?: string },
  creds: Partial<RazorpayCredentials>,
): RazorpayCredentials | null {
  if (deployment.RAZORPAY_MODE === "test") return assertTestMode("test", creds);
  if (deployment.RAZORPAY_MODE !== "live" || deployment.ENVIRONMENT !== "production") return null;
  if (!creds.keyId || !/^rzp_live_[A-Za-z0-9]+$/.test(creds.keyId)) return null;
  if (!creds.keySecret) return null;
  return { keyId: creds.keyId, keySecret: creds.keySecret };
}

export interface RazorpayClient {
  createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<RazorpayOrder>;
  findOrderByReceipt(receipt: string): Promise<RazorpayOrder | null>;
  /** Phase 2C. Authenticated GET /payments/:id. The result is schema-validated; nothing else is trusted. */
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  /** Phase 2C. Authenticated GET /orders/:id. */
  fetchOrder(orderId: string): Promise<GatewayOrder>;
}

/**
 * True when trying again later may succeed (timeout, network, Razorpay 5xx or 429). A 4xx such as an unknown id is not
 * retryable. Callers keep the local order pending in either case.
 */
export function isRetryable(err: unknown): boolean {
  if (!(err instanceof RazorpayError)) return true;
  if (err.kind === "timeout" || err.kind === "network") return true;
  if (err.kind === "api") return err.status === null || err.status >= 500 || err.status === 429;
  return false;
}

export function createRazorpayClient(
  creds: RazorpayCredentials,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = RAZORPAY_TIMEOUT_MS,
): RazorpayClient {
  const auth = `Basic ${btoa(`${creds.keyId}:${creds.keySecret}`)}`;

  async function call(path: string, init: RequestInit): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(`${API}${path}`, {
        ...init,
        signal: controller.signal,
        headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
      });
    } catch (err) {
      throw new RazorpayError(controller.signal.aborted || (err as Error)?.name === "AbortError" ? "timeout" : "network");
    } finally {
      clearTimeout(timer);
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new RazorpayError(res.ok ? "invalid_response" : "api", res.status);
    }
    if (!res.ok) {
      const parsed = errorSchema.safeParse(body);
      throw new RazorpayError("api", res.status, parsed.success ? (parsed.data.error.code ?? null) : null);
    }
    return body;
  }

  return {
    async createOrder({ amountPaise, receipt, notes }) {
      const body = await call("/orders", {
        method: "POST",
        body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes }),
      });
      const parsed = orderSchema.safeParse(body);
      // Never trust the response blindly: it must describe the order we asked for.
      if (!parsed.success || parsed.data.amount !== amountPaise || parsed.data.currency !== "INR" || parsed.data.receipt !== receipt) {
        throw new RazorpayError("invalid_response");
      }
      return parsed.data;
    },

    async fetchPayment(paymentId) {
      if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) throw new RazorpayError("invalid_response");
      const parsed = paymentEntitySchema.safeParse(await call(`/payments/${paymentId}`, { method: "GET" }));
      if (!parsed.success) throw new RazorpayError("invalid_response");
      return parsed.data;
    },

    async fetchOrder(orderId) {
      if (!/^order_[A-Za-z0-9]+$/.test(orderId)) throw new RazorpayError("invalid_response");
      const parsed = orderEntitySchema.safeParse(await call(`/orders/${orderId}`, { method: "GET" }));
      if (!parsed.success) throw new RazorpayError("invalid_response");
      return parsed.data;
    },

    async findOrderByReceipt(receipt) {
      const body = await call(`/orders?receipt=${encodeURIComponent(receipt)}&count=2`, { method: "GET" });
      const parsed = orderListSchema.safeParse(body);
      if (!parsed.success) throw new RazorpayError("invalid_response");
      const matches = parsed.data.items.filter((o) => o.receipt === receipt);
      return matches[0] ?? null;
    },
  };
}
