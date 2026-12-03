/**
 * Phase 2C payment core: pure checks and the atomic SQL for state transitions.
 *
 * This file deliberately has NO imports, so the Worker (through the bundler) and the local
 * reconciliation CLI (scripts/reconcile-test-payment.mjs, through Node type stripping) run exactly the
 * same rules and the same statements. It uses only Web Crypto and plain data.
 *
 * Trust model:
 *  - A checkout signature proves the browser holds a payment that Razorpay tied to a specific order.
 *    It does NOT prove the money was captured.
 *  - Capture is confirmed only by an authenticated server-side fetch from Razorpay (evaluateGatewayCapture)
 *    or by a webhook whose HMAC over the raw body was verified.
 *  - Every transition is a conditional UPDATE, so it is atomic, idempotent and never downgrades.
 */

export type Param = string | number | null;
export interface Stmt {
  sql: string;
  params: Param[];
}

// ---------------------------------------------------------------- gateway shapes (only the fields we use)

export interface GatewayPayment {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  method: string | null;
  amount_refunded: number;
  error_code: string | null;
  error_description: string | null;
  /** Unix seconds, as Razorpay reports it. */
  created_at: number | null;
}

export interface GatewayOrder {
  id: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string | null;
  status: string;
}

export interface LocalOrder {
  id: string;
  order_reference: string;
  amount_paise: number;
  currency: string;
  razorpay_order_id: string | null;
  status: string;
}

// ---------------------------------------------------------------- checkout signature

const enc = new TextEncoder();

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** The message Razorpay signs for a checkout payment: the STORED order id, "|", the payment id. */
export function checkoutSignatureMessage(storedRazorpayOrderId: string, razorpayPaymentId: string): string {
  return `${storedRazorpayOrderId}|${razorpayPaymentId}`;
}

/**
 * HMAC-SHA256 check using WebCrypto verify(), which compares in constant time. Malformed hex, an empty
 * signature or a wrong length returns false without comparing anything.
 */
export async function checkoutSignatureValid(
  keySecret: string,
  storedRazorpayOrderId: string,
  razorpayPaymentId: string,
  signatureHex: string,
): Promise<boolean> {
  const sig = hexToBytes(signatureHex);
  if (!sig || sig.length !== 32) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(keySecret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, enc.encode(checkoutSignatureMessage(storedRazorpayOrderId, razorpayPaymentId)));
}

// ---------------------------------------------------------------- gateway evaluation

export type RejectCode =
  | "payment_id_mismatch"
  | "order_mismatch"
  | "receipt_mismatch"
  | "amount_mismatch"
  | "currency_mismatch"
  | "payment_refunded"
  | "payment_failed"
  | "payment_not_captured"
  | "order_not_paid";

export type CaptureEvaluation =
  | { ok: true; capturedAt: string; method: string | null }
  | { ok: false; code: RejectCode; paymentStatus: string };

/** Razorpay's payment entity carries only created_at. For an auto-captured payment that is the best gateway time available. */
export function unixToIso(seconds: number | null, fallback: string): string {
  return typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : fallback;
}

/**
 * Decides, from gateway data alone, whether this payment may settle the local order.
 * Every identifier, amount and status must line up. Anything else is rejected with the first failing check.
 * `authorized` is NOT captured and never passes.
 */
export function evaluateGatewayCapture(
  local: LocalOrder,
  expectedPaymentId: string,
  payment: GatewayPayment,
  order: GatewayOrder,
  nowIso: string,
): CaptureEvaluation {
  const reject = (code: RejectCode): CaptureEvaluation => ({ ok: false, code, paymentStatus: payment.status });
  const stored = local.razorpay_order_id;

  if (payment.id !== expectedPaymentId) return reject("payment_id_mismatch");
  if (!stored || payment.order_id !== stored || order.id !== stored) return reject("order_mismatch");
  // Exact, case-sensitive comparison. "0" (digit) and "O" (letter) are different characters.
  if (order.receipt !== local.order_reference) return reject("receipt_mismatch");
  if (payment.amount !== local.amount_paise || order.amount !== local.amount_paise) return reject("amount_mismatch");
  if (payment.currency !== "INR" || order.currency !== "INR" || local.currency !== "INR") return reject("currency_mismatch");
  if (payment.status === "refunded" || payment.amount_refunded >= payment.amount) return reject("payment_refunded");
  if (payment.status === "failed") return reject("payment_failed");
  if (payment.status !== "captured" || payment.captured !== true) return reject("payment_not_captured");
  if (order.status !== "paid" || order.amount_paid !== local.amount_paise || order.amount_due !== 0) return reject("order_not_paid");

  return { ok: true, capturedAt: unixToIso(payment.created_at, nowIso), method: payment.method };
}

// ---------------------------------------------------------------- statements

const OPEN_PAYMENT_STATES = "'callback_received','authorized','created'";

export interface CaptureArgs {
  newPaymentRowId: string;
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number;
  currency: string;
  method: string | null;
  capturedAt: string;
  /** True only when the CHECKOUT signature was verified. A webhook or API fetch does not set it. */
  checkoutSignatureVerified: boolean;
  via: "checkout_verify" | "webhook" | "reconciliation";
  now: string;
}

export const INSERT_PAYMENT_IF_MISSING = `INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency, signature_verified, created_at, updated_at)
VALUES (?1, ?2, ?3, ?4, 'callback_received', ?5, ?6, 0, ?7, ?7)
ON CONFLICT (razorpay_payment_id) DO NOTHING`;

/**
 * 1) Payment becomes captured, only from an open state or a prior failure. Razorpay documents that a
 *    payment.failed can be followed by payment.captured for the same payment (UPI retry), so failed is open.
 *    It cannot touch captured, partially_refunded or refunded. It also cannot capture a second payment for an order
 *    that already has another captured one.
 */
export const CAPTURE_PAYMENT = `UPDATE payments
SET status = 'captured', method = COALESCE(?4, method), captured_at = COALESCE(captured_at, ?5),
    signature_verified = CASE WHEN ?6 = 1 THEN 1 ELSE signature_verified END,
    confirmed_via = COALESCE(confirmed_via, ?7), error_code = NULL, error_description = NULL, updated_at = ?8
WHERE razorpay_payment_id = ?1 AND order_id = ?2 AND razorpay_order_id = ?3
  AND amount_paise = ?9 AND currency = ?10
  AND status IN (${OPEN_PAYMENT_STATES}, 'failed')
  AND NOT EXISTS (SELECT 1 FROM payments o WHERE o.order_id = ?2 AND o.razorpay_payment_id <> ?1
                  AND o.status IN ('captured', 'partially_refunded', 'refunded'))`;

/** Records a verified checkout signature on an existing, still-open payment without claiming capture. */
export const MARK_SIGNATURE_VERIFIED = `UPDATE payments SET signature_verified = 1, updated_at = ?3
WHERE razorpay_payment_id = ?1 AND order_id = ?2 AND signature_verified = 0`;

/** 2) Order becomes paid only when a captured payment with the same id, amount and currency exists for it. paid_at is the server clock. */
export const MARK_ORDER_PAID = `UPDATE orders SET status = 'paid', paid_at = ?4, updated_at = ?4
WHERE id = ?1 AND razorpay_order_id = ?2 AND currency = 'INR' AND status IN ('created', 'pending')
  AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = orders.id AND p.razorpay_payment_id = ?3
              AND p.status IN ('captured', 'partially_refunded') AND p.amount_paise = orders.amount_paise AND p.currency = orders.currency)`;

export const MARK_ORDER_PENDING = `UPDATE orders SET status = 'pending', updated_at = ?2 WHERE id = ?1 AND status = 'created'`;

/**
 * Phase 2D. The fulfilment outbox row, inserted in the same batch that marks the order paid.
 * It is created only when ALL of these hold at that moment: the order is paid, a captured payment exists, and the order
 * is pinned to a release that may be delivered (published or superseded; never a draft).
 * `ON CONFLICT DO NOTHING` (no target) covers both unique rules (job_key, one confirmation per order), so a duplicate
 * callback, webhook or reconciliation inserts nothing. The WHERE clause is required by SQLite for INSERT ... SELECT ... ON CONFLICT.
 */
export const ENQUEUE_FULFILMENT_JOB = `INSERT INTO fulfilment_jobs (id, order_id, job_type, job_key, status, attempts, next_attempt_at, created_at, updated_at)
SELECT 'job_' || lower(hex(randomblob(12))), o.id, 'order_confirmation', 'order_confirmation:' || o.id, 'pending', 0, ?2, ?2, ?2
FROM orders o
JOIN product_releases r ON r.id = o.product_release_id AND r.product_id = o.product_id AND r.version = o.release_version
WHERE o.id = ?1 AND o.status = 'paid' AND r.status IN ('published', 'superseded')
  AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('captured', 'partially_refunded'))
ON CONFLICT DO NOTHING`;

/** created -> pending is only ever moved forward. Payment capture, order paid and the fulfilment job are one transaction. */
export function captureStatements(a: CaptureArgs): Stmt[] {
  return [
    { sql: INSERT_PAYMENT_IF_MISSING, params: [a.newPaymentRowId, a.orderId, a.razorpayPaymentId, a.razorpayOrderId, a.amountPaise, a.currency, a.now] },
    {
      sql: CAPTURE_PAYMENT,
      params: [a.razorpayPaymentId, a.orderId, a.razorpayOrderId, a.method, a.capturedAt, a.checkoutSignatureVerified ? 1 : 0, a.via, a.now, a.amountPaise, a.currency],
    },
    { sql: MARK_ORDER_PAID, params: [a.orderId, a.razorpayOrderId, a.razorpayPaymentId, a.now] },
    { sql: ENQUEUE_FULFILMENT_JOB, params: [a.orderId, a.now] },
  ];
}

export const MARK_PAYMENT_FAILED = `UPDATE payments SET status = 'failed', error_code = ?3, error_description = ?4, updated_at = ?5
WHERE razorpay_payment_id = ?1 AND order_id = ?2 AND status IN (${OPEN_PAYMENT_STATES}, 'failed')`;

/** A failure can only land on an open payment. It can never downgrade captured or refunded. The order is left alone: Razorpay lets the customer retry on the same order. */
export function failureStatements(a: {
  newPaymentRowId: string;
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number;
  currency: string;
  errorCode: string | null;
  errorDescription: string | null;
  now: string;
}): Stmt[] {
  return [
    { sql: INSERT_PAYMENT_IF_MISSING, params: [a.newPaymentRowId, a.orderId, a.razorpayPaymentId, a.razorpayOrderId, a.amountPaise, a.currency, a.now] },
    { sql: MARK_PAYMENT_FAILED, params: [a.razorpayPaymentId, a.orderId, a.errorCode?.slice(0, 64) ?? null, a.errorDescription?.slice(0, 200) ?? null, a.now] },
  ];
}

export const INSERT_REFUND = `INSERT INTO refunds (id, razorpay_refund_id, razorpay_payment_id, order_id, amount_paise, currency, status, created_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'processed', ?7)
ON CONFLICT (razorpay_refund_id) DO NOTHING`;

const REFUND_SUM = `(SELECT COALESCE(SUM(r.amount_paise), 0) FROM refunds r WHERE r.razorpay_payment_id = payments.razorpay_payment_id)`;

/** Totals are recomputed from the refunds table, so replays are harmless. A partial refund stays partially_refunded. */
export const APPLY_REFUND_TO_PAYMENT = `UPDATE payments
SET amount_refunded_paise = ${REFUND_SUM},
    status = CASE WHEN ${REFUND_SUM} >= amount_paise THEN 'refunded' WHEN ${REFUND_SUM} > 0 THEN 'partially_refunded' ELSE status END,
    refunded_at = CASE WHEN ${REFUND_SUM} >= amount_paise THEN COALESCE(refunded_at, ?2) ELSE refunded_at END,
    updated_at = ?2
WHERE razorpay_payment_id = ?1 AND status IN (${OPEN_PAYMENT_STATES}, 'captured', 'partially_refunded', 'refunded')`;

/** Only a FULLY refunded payment moves the order to refunded. A partial refund leaves the order paid. */
export const APPLY_REFUND_TO_ORDER = `UPDATE orders SET status = 'refunded', refunded_at = COALESCE(refunded_at, ?3), updated_at = ?3
WHERE id = ?1 AND status IN ('created', 'pending', 'paid')
  AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = orders.id AND p.razorpay_payment_id = ?2 AND p.status = 'refunded')`;

/**
 * Phase 2D. Revocation applies only once the ORDER is refunded (a full refund). Both statements check that in SQL, so a
 * partial refund (order stays paid) revokes nothing. A file that was already downloaded, or an attachment that was already
 * delivered, cannot be recalled; this only stops future downloads and unsent emails.
 */
export const REVOKE_TOKENS_ON_FULL_REFUND = `UPDATE download_tokens SET revoked_at = ?2, revoked_reason = 'full_refund'
WHERE order_id = ?1 AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM orders o WHERE o.id = ?1 AND o.status = 'refunded')`;

export const CANCEL_JOBS_ON_FULL_REFUND = `UPDATE fulfilment_jobs SET status = 'cancelled', locked_until = NULL, lock_owner = NULL, last_error_code = 'order_refunded', updated_at = ?2
WHERE order_id = ?1 AND job_type <> 'refund_confirmation' AND status IN ('pending', 'processing', 'retry', 'failed') AND EXISTS (SELECT 1 FROM orders o WHERE o.id = ?1 AND o.status = 'refunded')`;

/**
 * Refund confirmation email, one job per Razorpay refund. job_key = 'refund_confirmation:<refund id>' is unique, so a replayed
 * or second event for the same refund inserts nothing, and the provider idempotency key is built from the same job key.
 * It runs in the same batch as the refund row, so a recorded refund always has its job. A refund never cancels it.
 * The WHERE clause is required by SQLite for INSERT ... SELECT ... ON CONFLICT.
 */
export const ENQUEUE_REFUND_CONFIRMATION_JOB = `INSERT INTO fulfilment_jobs (id, order_id, job_type, job_key, refund_id, status, attempts, next_attempt_at, created_at, updated_at)
SELECT 'job_' || lower(hex(randomblob(12))), r.order_id, 'refund_confirmation', 'refund_confirmation:' || r.razorpay_refund_id, r.razorpay_refund_id, 'pending', 0, ?2, ?2, ?2
FROM refunds r
WHERE r.razorpay_refund_id = ?1
ON CONFLICT DO NOTHING`;

export function refundStatements(a: {
  newRefundRowId: string;
  razorpayRefundId: string;
  razorpayPaymentId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  now: string;
}): Stmt[] {
  return [
    { sql: INSERT_REFUND, params: [a.newRefundRowId, a.razorpayRefundId, a.razorpayPaymentId, a.orderId, a.amountPaise, a.currency, a.now] },
    { sql: APPLY_REFUND_TO_PAYMENT, params: [a.razorpayPaymentId, a.now] },
    { sql: APPLY_REFUND_TO_ORDER, params: [a.orderId, a.razorpayPaymentId, a.now] },
    { sql: REVOKE_TOKENS_ON_FULL_REFUND, params: [a.orderId, a.now] },
    { sql: CANCEL_JOBS_ON_FULL_REFUND, params: [a.orderId, a.now] },
    { sql: ENQUEUE_REFUND_CONFIRMATION_JOB, params: [a.razorpayRefundId, a.now] },
  ];
}

/** Webhook event bookkeeping. One row per provider event id. */
export const INSERT_WEBHOOK_EVENT = `INSERT INTO webhook_events (id, provider, provider_event_id, event_type, payload_hash, status, received_at)
VALUES (?1, 'razorpay', ?2, ?3, ?4, 'received', ?5)
ON CONFLICT (provider, provider_event_id) DO NOTHING`;

export const FINISH_WEBHOOK_EVENT = `UPDATE webhook_events SET status = ?2, error = ?3, processed_at = ?4 WHERE id = ?1`;
