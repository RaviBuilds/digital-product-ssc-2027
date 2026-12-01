/**
 * Phase 2C: trusted payment verification (POST /v1/payments/verify) and shared transition helpers.
 *
 * Order of checks. Nothing is written until the cheap, local checks pass:
 *   1. Rate limit. Order reference must exist and have a stored Razorpay order id.
 *   2. The browser's order id (if sent) must equal the stored one. It is never used as the authority.
 *   3. HMAC-SHA256(key_secret, STORED_order_id + "|" + payment_id) must equal the signature (constant time).
 *   4. The payment id must not belong to another order.
 *   5. Record "signature verified, still pending" so a gateway outage leaves the order pending and retryable.
 *   6. Fetch the payment and the order from Razorpay with the server's credentials and compare everything.
 *   7. Only then one atomic D1 batch moves payment -> captured and order -> paid.
 * A valid signature alone is never treated as proof of capture.
 */
import type { VerifyPaymentResponse } from "@phixl/shared-types";
import { fail, type Failure } from "./orders";
import {
  captureStatements,
  checkoutSignatureValid,
  evaluateGatewayCapture,
  failureStatements,
  INSERT_PAYMENT_IF_MISSING,
  MARK_ORDER_PENDING,
  MARK_SIGNATURE_VERIFIED,
  type CaptureEvaluation,
  type GatewayOrder,
  type GatewayPayment,
  type LocalOrder,
  type Stmt,
} from "./paymentCore";
import { isRetryable, type RazorpayClient } from "./razorpay";
import { tryConsume } from "./rateLimit";
import { randomId } from "./security";

export const VERIFY_LIMIT = { limit: 30, windowMs: 15 * 60_000 } as const;

export interface PaymentContext {
  db: D1Database;
  now: Date;
  razorpay: RazorpayClient;
  keySecret: string;
}

/** Runs statements in one D1 batch, which is a single transaction. */
export async function runStatements(db: D1Database, stmts: Stmt[], extra: D1PreparedStatement[] = []): Promise<D1Result[]> {
  return db.batch([...stmts.map((s) => db.prepare(s.sql).bind(...s.params)), ...extra]);
}

const ORDER_SQL =
  "SELECT id, order_reference, amount_paise, currency, razorpay_order_id, status FROM orders WHERE order_reference = ?";

export interface PaymentRow {
  order_id: string;
  status: string;
  signature_verified: number;
}

export async function findPayment(db: D1Database, razorpayPaymentId: string): Promise<PaymentRow | null> {
  return db
    .prepare("SELECT order_id, status, signature_verified FROM payments WHERE razorpay_payment_id = ?")
    .bind(razorpayPaymentId)
    .first<PaymentRow>();
}

export interface VerifyArgs {
  orderReference: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  razorpayOrderId?: string;
  ipHash: string;
}

export type VerifyResult = { ok: true; httpStatus: 200 | 202; result: VerifyPaymentResponse } | Failure;

const PAID_PAYMENT_STATES = ["captured", "partially_refunded"];

export async function verifyPayment(ctx: PaymentContext, args: VerifyArgs): Promise<VerifyResult> {
  const { db, now } = ctx;
  const nowIso = now.toISOString();

  const limit = await tryConsume(db, "payment_verify_ip", args.ipHash, VERIFY_LIMIT.limit, VERIFY_LIMIT.windowMs, now);
  if (!limit.ok) {
    return fail(429, "rate_limited", "Too many requests. Please try again later.", {
      retryAfterSeconds: limit.retryAfterSeconds,
      details: { retryAfterSeconds: limit.retryAfterSeconds },
    });
  }

  const order = await db.prepare(ORDER_SQL).bind(args.orderReference).first<LocalOrder>();
  if (!order || !order.razorpay_order_id) return fail(404, "order_not_found", "Order not found.");

  // The browser's order id is a consistency check only. The stored id is the authority.
  if (args.razorpayOrderId !== undefined && args.razorpayOrderId !== order.razorpay_order_id) {
    return fail(409, "payment_mismatch", "This payment does not belong to this order.");
  }

  const signatureOk = await checkoutSignatureValid(ctx.keySecret, order.razorpay_order_id, args.razorpayPaymentId, args.razorpaySignature);
  if (!signatureOk) return fail(400, "signature_invalid", "The payment could not be verified.");

  const known = await findPayment(db, args.razorpayPaymentId);
  if (known && known.order_id !== order.id) return fail(409, "payment_conflict", "This payment could not be recorded.");

  if (order.status === "refunded") {
    return fail(409, "order_not_payable", "This order can no longer be paid. Check its status.");
  }
  if (order.status === "paid") {
    if (known && PAID_PAYMENT_STATES.includes(known.status)) {
      // Idempotent repeat: nothing changes except remembering that the checkout signature was verified.
      await db.prepare(MARK_SIGNATURE_VERIFIED).bind(args.razorpayPaymentId, order.id, nowIso).run();
      return { ok: true, httpStatus: 200, result: { orderReference: order.order_reference, status: "paid", paymentStatus: known.status } };
    }
    // Paid through a different payment. Never attach a second payment.
    return fail(409, "payment_conflict", "This payment could not be recorded.");
  }

  // Signature is valid, so this payment really belongs to this order. Record that before calling the gateway,
  // so an outage leaves the order pending with a verified signature, ready to retry or reconcile.
  await runStatements(db, [
    { sql: INSERT_PAYMENT_IF_MISSING, params: [randomId("pay"), order.id, args.razorpayPaymentId, order.razorpay_order_id, order.amount_paise, order.currency, nowIso] },
    { sql: MARK_SIGNATURE_VERIFIED, params: [args.razorpayPaymentId, order.id, nowIso] },
    { sql: MARK_ORDER_PENDING, params: [order.id, nowIso] },
  ]);

  let payment: GatewayPayment;
  let gatewayOrder: GatewayOrder;
  try {
    [payment, gatewayOrder] = await Promise.all([ctx.razorpay.fetchPayment(args.razorpayPaymentId), ctx.razorpay.fetchOrder(order.razorpay_order_id)]);
  } catch (err) {
    const retryable = isRetryable(err);
    console.error(`[payments] verify gateway ${(err as { kind?: string }).kind ?? "error"} status=${(err as { status?: number }).status ?? "-"} ref=${order.order_reference}`);
    return fail(retryable ? 503 : 502, retryable ? "payment_provider_unavailable" : "payment_provider_error", "We could not confirm the payment yet. Your order is still pending. Please try again shortly.", {
      details: { retryable },
      ...(retryable ? { retryAfterSeconds: 30 } : {}),
    });
  }

  const evaluation = evaluateGatewayCapture(order, args.razorpayPaymentId, payment, gatewayOrder, nowIso);
  if (!evaluation.ok) return rejectionResult(ctx, order, args.razorpayPaymentId, payment, evaluation);

  await runStatements(
    db,
    captureStatements({
      newPaymentRowId: randomId("pay"),
      orderId: order.id,
      razorpayOrderId: order.razorpay_order_id,
      razorpayPaymentId: args.razorpayPaymentId,
      amountPaise: order.amount_paise,
      currency: order.currency,
      method: evaluation.method,
      capturedAt: evaluation.capturedAt,
      checkoutSignatureVerified: true,
      via: "checkout_verify",
      now: nowIso,
    }),
  );

  // Report what the database says, not what we hoped for. Two concurrent verifications both end up here and agree.
  const after = await db.prepare("SELECT status FROM orders WHERE id = ?").bind(order.id).first<{ status: string }>();
  const payRow = await findPayment(db, args.razorpayPaymentId);
  if (after?.status === "paid" && payRow && PAID_PAYMENT_STATES.includes(payRow.status)) {
    return { ok: true, httpStatus: 200, result: { orderReference: order.order_reference, status: "paid", paymentStatus: payRow.status } };
  }
  return fail(409, "payment_conflict", "This payment could not be recorded.");
}

async function rejectionResult(
  ctx: PaymentContext,
  order: LocalOrder,
  paymentId: string,
  payment: GatewayPayment,
  ev: Extract<CaptureEvaluation, { ok: false }>,
): Promise<VerifyResult> {
  const nowIso = ctx.now.toISOString();
  console.error(`[payments] verify rejected reason=${ev.code} gatewayStatus=${ev.paymentStatus} ref=${order.order_reference}`);

  if (ev.code === "payment_not_captured") {
    // Authorized (or otherwise not captured) is not paid. Keep the order pending.
    if (payment.status === "authorized") {
      await ctx.db
        .prepare("UPDATE payments SET status = 'authorized', updated_at = ?3 WHERE razorpay_payment_id = ?1 AND order_id = ?2 AND status IN ('callback_received','created')")
        .bind(paymentId, order.id, nowIso)
        .run();
    }
    return { ok: true, httpStatus: 202, result: { orderReference: order.order_reference, status: "pending", paymentStatus: payment.status } };
  }
  if (ev.code === "payment_failed") {
    await runStatements(
      ctx.db,
      failureStatements({
        newPaymentRowId: randomId("pay"),
        orderId: order.id,
        razorpayOrderId: order.razorpay_order_id ?? "",
        razorpayPaymentId: paymentId,
        amountPaise: order.amount_paise,
        currency: order.currency,
        errorCode: payment.error_code,
        errorDescription: payment.error_description,
        now: nowIso,
      }),
    );
    return fail(402, "payment_failed", "The payment did not go through. You have not been charged.");
  }
  // Any mismatch or refund: nothing changes locally.
  return fail(409, "payment_mismatch", "The payment could not be matched to this order.", { details: { reason: ev.code } });
}
