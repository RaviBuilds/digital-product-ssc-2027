/**
 * Phase 2C: POST /v1/webhooks/razorpay.
 *
 * Request handling order:
 *   1. Webhook secret must be configured and different from the API key secret.
 *   2. Read the RAW body bytes. HMAC-SHA256(webhook_secret, raw bytes) must equal X-Razorpay-Signature
 *      (constant time). Nothing is parsed, persisted or processed before this passes.
 *   3. X-Razorpay-Event-Id deduplicates deliveries: one webhook_events row per event id (unique constraint).
 *   4. The business change and the "processed" mark go in ONE D1 batch. A 2xx is returned only after that batch
 *      committed, or after a verified event was durably recorded as ignored. If D1 fails the response is a 5xx,
 *      so Razorpay redelivers.
 *   5. Handlers are idempotent and monotonic (see paymentCore.ts), so a concurrent or out-of-order delivery cannot
 *      transition twice or downgrade a captured payment.
 *
 * Storage is minimal: the event id, type, a SHA-256 of the body, a status and a short reason code.
 * The payload (which carries the customer's email and phone) is never stored or logged.
 *
 * Events and payload shapes follow https://razorpay.com/docs/webhooks/payloads/ (payments, orders, refunds):
 *   payment.captured / payment.failed -> payload.payment.entity
 *   order.paid                        -> payload.payment.entity + payload.order.entity
 *   refund.processed                  -> payload.refund.entity + payload.payment.entity
 */
import { z } from "zod";
import {
  captureStatements,
  failureStatements,
  FINISH_WEBHOOK_EVENT,
  INSERT_PAYMENT_IF_MISSING,
  INSERT_WEBHOOK_EVENT,
  refundStatements,
  unixToIso,
  type LocalOrder,
  type Stmt,
} from "./paymentCore";
import { findPayment, runStatements } from "./payments";
import { orderEntitySchema, paymentEntitySchema, refundEntitySchema } from "./razorpay";
import { hmacMatchesBytes, randomId, sha256Hex } from "./security";

export const WEBHOOK_MAX_BYTES = 256 * 1024;
export const SUPPORTED_EVENTS = ["payment.captured", "payment.failed", "order.paid", "refund.processed"] as const;

export interface WebhookContext {
  db: D1Database;
  now: Date;
  webhookSecret: string | undefined;
  keySecret: string | undefined;
}

export interface WebhookResponse {
  status: number;
  body: Record<string, unknown>;
}

const envelopeSchema = z.object({
  event: z.string().max(64),
  created_at: z.number().int().nullish(),
  payload: z.record(z.string(), z.unknown()),
});

type Outcome = { kind: "apply"; statements: Stmt[] } | { kind: "ignore"; reason: string };
const ignore = (reason: string): Outcome => ({ kind: "ignore", reason });

const entityOf = (payload: Record<string, unknown>, key: string): unknown => (payload[key] as { entity?: unknown } | undefined)?.entity;

const ORDER_BY_RZP = "SELECT id, order_reference, amount_paise, currency, razorpay_order_id, status FROM orders WHERE razorpay_order_id = ?";

export async function handleRazorpayWebhook(ctx: WebhookContext, request: Request): Promise<WebhookResponse> {
  const { db } = ctx;
  if (!ctx.webhookSecret || (ctx.keySecret && ctx.webhookSecret === ctx.keySecret)) {
    // Never fall back to the API key secret for webhooks.
    console.error("[webhook] RAZORPAY_WEBHOOK_SECRET is missing or equals the API key secret");
    return { status: 500, body: { error: { code: "server_misconfigured", message: "The service is not available right now." } } };
  }

  const declared = Number.parseInt(request.headers.get("Content-Length") ?? "0", 10);
  if (Number.isFinite(declared) && declared > WEBHOOK_MAX_BYTES) return bad(413, "payload_too_large");
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > WEBHOOK_MAX_BYTES) return bad(413, "payload_too_large");

  const signature = request.headers.get("X-Razorpay-Signature");
  if (!signature) return bad(400, "signature_missing");
  if (!(await hmacMatchesBytes(ctx.webhookSecret, raw, signature.trim()))) return bad(401, "signature_invalid");

  // From here on the sender is authenticated as Razorpay.
  const eventId = request.headers.get("X-Razorpay-Event-Id")?.trim() ?? "";
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(eventId)) return bad(400, "event_id_invalid");

  let envelope: z.infer<typeof envelopeSchema>;
  try {
    const parsed = envelopeSchema.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(raw)));
    if (!parsed.success) return bad(400, "payload_invalid");
    envelope = parsed.data;
  } catch {
    return bad(400, "payload_invalid");
  }

  const nowIso = ctx.now.toISOString();
  let eventRowId = randomId("whk");
  try {
    await db.prepare(INSERT_WEBHOOK_EVENT).bind(eventRowId, eventId, envelope.event, await sha256Hex(raw), nowIso).run();
    const row = await db
      .prepare("SELECT id, status FROM webhook_events WHERE provider = 'razorpay' AND provider_event_id = ?")
      .bind(eventId)
      .first<{ id: string; status: string }>();
    if (!row) throw new Error("webhook event row missing after insert");
    eventRowId = row.id;
    if (row.status === "processed" || row.status === "ignored") {
      return { status: 200, body: { received: true, duplicate: true } };
    }

    const outcome = await decide(ctx, envelope, nowIso);
    if (outcome.kind === "apply") {
      await runStatements(db, outcome.statements, [db.prepare(FINISH_WEBHOOK_EVENT).bind(row.id, "processed", null, nowIso)]);
      return { status: 200, body: { received: true, status: "processed" } };
    }
    await db.prepare(FINISH_WEBHOOK_EVENT).bind(row.id, "ignored", outcome.reason, nowIso).run();
    console.warn(`[webhook] ignored event=${envelope.event} reason=${outcome.reason}`);
    return { status: 200, body: { received: true, status: "ignored" } };
  } catch (err) {
    console.error(`[webhook] processing failed event=${envelope.event} ${(err as Error)?.name ?? "error"}`);
    // Best effort bookkeeping. If D1 is down this fails too, and the 5xx below makes Razorpay redeliver.
    await db
      .prepare(FINISH_WEBHOOK_EVENT)
      .bind(eventRowId, "failed", "processing_error", nowIso)
      .run()
      .catch(() => undefined);
    return { status: 500, body: { error: { code: "processing_failed", message: "The event could not be recorded. Please retry." } } };
  }
}

function bad(status: number, code: string): WebhookResponse {
  return { status, body: { error: { code, message: "Webhook rejected." } } };
}

async function decide(ctx: WebhookContext, envelope: z.infer<typeof envelopeSchema>, nowIso: string): Promise<Outcome> {
  switch (envelope.event) {
    case "payment.captured":
    case "order.paid":
      return capturedEvent(ctx, envelope, nowIso);
    case "payment.failed":
      return failedEvent(ctx, envelope, nowIso);
    case "refund.processed":
      return refundEvent(ctx, envelope, nowIso);
    default:
      return ignore("unsupported_event");
  }
}

async function localOrderFor(db: D1Database, razorpayOrderId: string | null): Promise<LocalOrder | null> {
  if (!razorpayOrderId) return null;
  return db.prepare(ORDER_BY_RZP).bind(razorpayOrderId).first<LocalOrder>();
}

async function capturedEvent(ctx: WebhookContext, env: z.infer<typeof envelopeSchema>, nowIso: string): Promise<Outcome> {
  const pay = paymentEntitySchema.safeParse(entityOf(env.payload, "payment"));
  if (!pay.success) return ignore("payload_invalid");
  const p = pay.data;
  const order = await localOrderFor(ctx.db, p.order_id);
  if (!order) return ignore("unknown_order");

  if (p.status !== "captured" || p.captured !== true) return ignore("payment_not_captured");
  if (p.amount !== order.amount_paise || p.currency !== "INR" || order.currency !== "INR") return ignore("amount_or_currency_mismatch");
  if (p.amount_refunded >= p.amount) return ignore("payment_refunded");

  if (env.event === "order.paid") {
    // The order entity must describe THIS order, fully paid, with our receipt.
    const o = orderEntitySchema.safeParse(entityOf(env.payload, "order"));
    if (!o.success) return ignore("payload_invalid");
    if (o.data.id !== order.razorpay_order_id || o.data.receipt !== order.order_reference) return ignore("order_mismatch");
    if (o.data.status !== "paid" || o.data.amount !== order.amount_paise || o.data.amount_paid !== order.amount_paise || o.data.amount_due !== 0 || o.data.currency !== "INR") {
      return ignore("order_not_paid");
    }
  }

  if (order.status === "refunded") return ignore("order_refunded");
  const known = await findPayment(ctx.db, p.id);
  if (known && known.order_id !== order.id) return ignore("payment_order_conflict");
  const other = await ctx.db
    .prepare("SELECT 1 AS x FROM payments WHERE order_id = ? AND razorpay_payment_id <> ? AND status IN ('captured','partially_refunded','refunded') LIMIT 1")
    .bind(order.id, p.id)
    .first();
  if (other) return ignore("order_has_other_payment");

  return {
    kind: "apply",
    statements: captureStatements({
      newPaymentRowId: randomId("pay"),
      orderId: order.id,
      razorpayOrderId: order.razorpay_order_id as string,
      razorpayPaymentId: p.id,
      amountPaise: order.amount_paise,
      currency: order.currency,
      method: p.method,
      // The payload is a snapshot taken when the event occurred, so the event time is the capture time.
      capturedAt: unixToIso(env.created_at ?? p.created_at, nowIso),
      checkoutSignatureVerified: false,
      via: "webhook",
      now: nowIso,
    }),
  };
}

async function failedEvent(ctx: WebhookContext, env: z.infer<typeof envelopeSchema>, nowIso: string): Promise<Outcome> {
  const pay = paymentEntitySchema.safeParse(entityOf(env.payload, "payment"));
  if (!pay.success) return ignore("payload_invalid");
  const p = pay.data;
  const order = await localOrderFor(ctx.db, p.order_id);
  if (!order) return ignore("unknown_order");
  if (p.status !== "failed") return ignore("payment_not_failed");

  const known = await findPayment(ctx.db, p.id);
  if (known && known.order_id !== order.id) return ignore("payment_order_conflict");
  // A failure that arrives after a capture (out of order delivery) must never downgrade it.
  if (known && ["captured", "partially_refunded", "refunded"].includes(known.status)) return ignore("already_captured");

  return {
    kind: "apply",
    statements: failureStatements({
      newPaymentRowId: randomId("pay"),
      orderId: order.id,
      razorpayOrderId: order.razorpay_order_id as string,
      razorpayPaymentId: p.id,
      amountPaise: order.amount_paise,
      currency: order.currency,
      errorCode: p.error_code,
      errorDescription: p.error_description,
      now: nowIso,
    }),
  };
}

async function refundEvent(ctx: WebhookContext, env: z.infer<typeof envelopeSchema>, nowIso: string): Promise<Outcome> {
  const refund = refundEntitySchema.safeParse(entityOf(env.payload, "refund"));
  const pay = paymentEntitySchema.safeParse(entityOf(env.payload, "payment"));
  if (!refund.success || !pay.success) return ignore("payload_invalid");
  const r = refund.data;
  const p = pay.data;
  if (r.status !== "processed") return ignore("refund_not_processed");
  if (r.payment_id !== p.id) return ignore("payment_mismatch");

  const order = await localOrderFor(ctx.db, p.order_id);
  if (!order) return ignore("unknown_order");
  if (p.amount !== order.amount_paise || p.currency !== "INR" || r.currency !== "INR") return ignore("amount_or_currency_mismatch");
  if (r.amount > order.amount_paise) return ignore("refund_amount_invalid");

  const known = await findPayment(ctx.db, p.id);
  if (known && known.order_id !== order.id) return ignore("payment_order_conflict");

  const statements: Stmt[] = [];
  if (!known) {
    // Refund arrived before we saw the payment. Create the row so the refund has something to attach to.
    statements.push({
      sql: INSERT_PAYMENT_IF_MISSING,
      params: [randomId("pay"), order.id, p.id, order.razorpay_order_id, order.amount_paise, order.currency, nowIso],
    });
  }
  statements.push(
    ...refundStatements({
      newRefundRowId: randomId("rfd"),
      razorpayRefundId: r.id,
      razorpayPaymentId: p.id,
      orderId: order.id,
      amountPaise: r.amount,
      currency: r.currency,
      now: nowIso,
    }),
  );
  return { kind: "apply", statements };
}
