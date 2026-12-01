/**
 * Phase 2C: server-side reconciliation of pending orders.
 *
 * Not an HTTP route. It runs from the Worker's `scheduled` handler (a Cron Trigger, which Cloudflare invokes and
 * the internet cannot) and from tests. Each run is bounded (default 20 payments), and only touches orders that have
 * been pending for a minimum age, so it does not race a verify call that is still in flight.
 *
 * For each pending order that has a Razorpay order id and a not-yet-settled payment it fetches the payment and the
 * order from Razorpay with the Worker's own Test Mode credentials (so it can only ever read this account's records),
 * runs the same evaluateGatewayCapture() as /v1/payments/verify and applies the same atomic transition.
 * A stored browser signature that fails verification blocks the transition. A missing one does not: the
 * authenticated gateway read is the proof of capture.
 */
import { captureStatements, checkoutSignatureValid, evaluateGatewayCapture, failureStatements, type LocalOrder } from "./paymentCore";
import { runStatements, type PaymentContext } from "./payments";
import { isRetryable } from "./razorpay";
import { randomId } from "./security";

export const RECONCILE_DEFAULTS = { limit: 20, minAgeSeconds: 120 } as const;

export interface ReconcileSummary {
  examined: number;
  paid: number;
  stillPending: number;
  failed: number;
  rejected: { orderReference: string; reason: string }[];
  gatewayErrors: number;
}

interface PendingRow extends LocalOrder {
  razorpay_payment_id: string;
  callback_signature: string | null;
}

export async function reconcilePendingOrders(
  ctx: PaymentContext,
  opts: { limit?: number; minAgeSeconds?: number } = {},
): Promise<ReconcileSummary> {
  const limit = Math.min(Math.max(opts.limit ?? RECONCILE_DEFAULTS.limit, 1), 50);
  const cutoff = new Date(ctx.now.getTime() - (opts.minAgeSeconds ?? RECONCILE_DEFAULTS.minAgeSeconds) * 1000).toISOString();
  const nowIso = ctx.now.toISOString();

  const { results } = await ctx.db
    .prepare(
      `SELECT o.id, o.order_reference, o.amount_paise, o.currency, o.razorpay_order_id, o.status,
              p.razorpay_payment_id, p.callback_signature
       FROM orders o JOIN payments p ON p.order_id = o.id
       WHERE o.status = 'pending' AND o.razorpay_order_id IS NOT NULL
         AND p.status IN ('callback_received', 'authorized') AND o.updated_at <= ?1
       ORDER BY o.updated_at ASC LIMIT ?2`,
    )
    .bind(cutoff, limit)
    .all<PendingRow>();

  const summary: ReconcileSummary = { examined: results.length, paid: 0, stillPending: 0, failed: 0, rejected: [], gatewayErrors: 0 };

  for (const row of results) {
    const rzOrderId = row.razorpay_order_id as string;
    try {
      const [payment, gwOrder] = await Promise.all([ctx.razorpay.fetchPayment(row.razorpay_payment_id), ctx.razorpay.fetchOrder(rzOrderId)]);
      const ev = evaluateGatewayCapture(row, row.razorpay_payment_id, payment, gwOrder, nowIso);

      if (!ev.ok) {
        if (ev.code === "payment_not_captured") summary.stillPending++;
        else if (ev.code === "payment_failed") {
          await runStatements(
            ctx.db,
            failureStatements({
              newPaymentRowId: randomId("pay"),
              orderId: row.id,
              razorpayOrderId: rzOrderId,
              razorpayPaymentId: row.razorpay_payment_id,
              amountPaise: row.amount_paise,
              currency: row.currency,
              errorCode: payment.error_code,
              errorDescription: payment.error_description,
              now: nowIso,
            }),
          );
          summary.failed++;
        } else summary.rejected.push({ orderReference: row.order_reference, reason: ev.code });
        continue;
      }

      let signatureVerified = false;
      if (row.callback_signature) {
        signatureVerified = await checkoutSignatureValid(ctx.keySecret, rzOrderId, row.razorpay_payment_id, row.callback_signature);
        if (!signatureVerified) {
          summary.rejected.push({ orderReference: row.order_reference, reason: "stored_signature_invalid" });
          continue;
        }
      }

      await runStatements(
        ctx.db,
        captureStatements({
          newPaymentRowId: randomId("pay"),
          orderId: row.id,
          razorpayOrderId: rzOrderId,
          razorpayPaymentId: row.razorpay_payment_id,
          amountPaise: row.amount_paise,
          currency: row.currency,
          method: ev.method,
          capturedAt: ev.capturedAt,
          checkoutSignatureVerified: signatureVerified,
          via: "reconciliation",
          now: nowIso,
        }),
      );
      summary.paid++;
    } catch (err) {
      summary.gatewayErrors++;
      console.error(`[reconcile] ${isRetryable(err) ? "retryable" : "error"} ${(err as { kind?: string }).kind ?? (err as Error)?.name ?? "error"} ref=${row.order_reference}`);
    }
  }
  return summary;
}
