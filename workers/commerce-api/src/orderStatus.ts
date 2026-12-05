/**
 * Phase 2D: GET /v1/orders/:orderReference/status
 *
 * Authorisation: `Authorization: Bearer <token>`, where the token is EITHER
 *   - the order status token: a random 256-bit capability handed to the browser that created the order (POST /v1/orders). D1 stores
 *     only its keyed hash and an expiry (24 hours); OR
 *   - the order recovery token (`v1.<expiry>.<hmac>`, see recoveryToken.ts): stateless, bound to (order reference, product slug), valid
 *     until 2027-03-31. Presenting it also renews the order's download window so the buyer can reopen the files all exam season.
 * The order reference alone, which can appear in emails, screenshots and support chats, never authorises anything.
 * An unknown reference, a wrong token and an expired token all get the same 404.
 *
 * It is read-only. It never contacts Razorpay and never sends email. (The caller may nudge the outbox afterwards; that
 * is the same claim-by-lease path as the scheduler, so repeated polling cannot produce a second email.)
 *
 * It never returns an internal id, a payment secret, an R2 key or a raw provider payload. The buyer's own email and phone are
 * returned to a valid token holder (the success page needs them). For a paid order it also returns `orderToken`, the recovery token.
 */
import type { DownloadLink, EmailDeliveryStatus, OrderStage, OrderStatusResponse } from "@phixl/shared-types";
import { buildDownloadUrl, getActiveToken, refreshTokenForRecovery, TokenError } from "./downloadTokens";
import { checkEligibility } from "./eligibility";
import { parseProductEmailConfig } from "./confirmationEmail";
import { STATUS_TOKEN_FORMAT, statusTokenHash } from "./orders";
import { tryConsume } from "./rateLimit";
import { RECOVERY_TOKEN_FORMAT, signRecoveryToken, verifyRecoveryToken } from "./recoveryToken";

export const STATUS_LIMIT = { limit: 240, windowMs: 15 * 60_000 } as const;
const ORDER_REFERENCE_FORMAT = /^PHX-[0-9A-Z]{20}$/;

export interface StatusContext {
  db: D1Database;
  /** OTP_HASH_SECRET: keys the status-token hash and the client-IP hash, as for the other order routes. */
  secret: string;
  /** DOWNLOAD_TOKEN_SECRET: derives the download token shown in the links. */
  tokenSecret: string;
  now: Date;
  ipHash: string;
  apiBaseUrl: string;
  /** Download window and per-file allowance used when a recovery visit renews the download token. */
  downloadTtlHours?: number;
  maxDownloads?: number;
}

export type StatusResult =
  | { ok: true; body: OrderStatusResponse; /** True when the outbox has work for this order that a run could advance. */ outboxActive: boolean; orderId: string }
  | { ok: false; status: 404 | 429; code: string; retryAfterSeconds?: number };

interface OrderRow {
  id: string;
  order_reference: string;
  status: string;
  product_slug: string;
  product_name: string;
  config_json: string;
  status_token_expires_at: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  amount_paise: number;
  currency: string;
  release_version: string;
}

const POLL_FAST = 3;
const POLL_SLOW = 8;

const EMAIL_STATUS: Record<string, EmailDeliveryStatus> = {
  pending: "queued",
  processing: "sending",
  retry: "retrying",
  sent: "sent",
  failed: "failed",
};

export async function getOrderStatus(ctx: StatusContext, orderReference: string, bearer: string | null): Promise<StatusResult> {
  const { db } = ctx;
  const notFound = { ok: false, status: 404, code: "order_not_found" } as const;

  const limit = await tryConsume(db, "order_status_ip", ctx.ipHash, STATUS_LIMIT.limit, STATUS_LIMIT.windowMs, ctx.now);
  if (!limit.ok) return { ok: false, status: 429, code: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds };

  if (!ORDER_REFERENCE_FORMAT.test(orderReference) || !bearer) return notFound;
  const isRecovery = RECOVERY_TOKEN_FORMAT.test(bearer);
  if (!isRecovery && !STATUS_TOKEN_FORMAT.test(bearer)) return notFound;

  const columns = `o.id, o.order_reference, o.status, o.product_slug, p.name AS product_name, p.config_json, o.status_token_expires_at,
              o.customer_email, o.customer_phone, o.amount_paise, o.currency, o.release_version`;
  let order: OrderRow | null;
  if (isRecovery) {
    // The order is found by reference alone; the signature (bound to reference + product slug) is the authorisation.
    order = await db
      .prepare(`SELECT ${columns} FROM orders o JOIN products p ON p.id = o.product_id WHERE o.order_reference = ?`)
      .bind(orderReference)
      .first<OrderRow>();
    if (!order || !(await verifyRecoveryToken(ctx.tokenSecret, order.order_reference, order.product_slug, bearer, ctx.now))) return notFound;
  } else {
    order = await db
      .prepare(`SELECT ${columns} FROM orders o JOIN products p ON p.id = o.product_id WHERE o.order_reference = ? AND o.status_token_hash = ?`)
      .bind(orderReference, await statusTokenHash(ctx.secret, bearer))
      .first<OrderRow>();
    if (!order || !order.status_token_expires_at || order.status_token_expires_at <= ctx.now.toISOString()) return notFound;
  }

  // The recovery token is issued for a paid order, on every status read, so the success page can build the permanent link.
  const orderToken =
    order.status === "paid" && ctx.tokenSecret ? await signRecoveryToken(ctx.tokenSecret, order.order_reference, order.product_slug) : undefined;
  const buyerEmail = (order.customer_email ?? "").trim();

  const support = parseProductEmailConfig(order.config_json, order.product_name).supportEmail;
  const base = {
    orderReference: order.order_reference,
    productName: order.product_name,
    productSlug: order.product_slug,
    customerEmail: buyerEmail,
    customerPhone: order.customer_phone ?? "",
    amountPaise: order.amount_paise,
    currency: order.currency,
    release: order.release_version,
    ...(orderToken ? { orderToken } : {}),
  };
  const done = (stage: OrderStage, terminal: boolean, extra: Partial<OrderStatusResponse> = {}, outboxActive = false): StatusResult => ({
    ok: true,
    orderId: order.id,
    outboxActive,
    body: { ...base, stage, terminal, ...(terminal ? {} : { pollAfterSeconds: stage === "payment_pending" ? POLL_SLOW : POLL_FAST }), ...(support ? { supportEmail: support } : {}), ...extra },
  });

  if (order.status === "refunded") return done("refunded", true);

  if (order.status !== "paid") {
    const { results } = await db.prepare("SELECT status FROM payments WHERE order_id = ? ORDER BY updated_at DESC LIMIT 1").bind(order.id).all<{ status: string }>();
    // A failed attempt is shown as such. The order is still open, so the customer can retry in the same Razorpay window.
    return results[0]?.status === "failed" ? done("payment_failed", true) : done("payment_pending", false);
  }

  const job = await db
    .prepare("SELECT status FROM fulfilment_jobs WHERE order_id = ? AND job_type = 'order_confirmation'")
    .bind(order.id)
    .first<{ status: string }>();
  // No email on the order: there is no email delivery to report (the confirmation job is skipped).
  const email = buyerEmail && job && EMAIL_STATUS[job.status] ? { email: { status: EMAIL_STATUS[job.status] } } : {};
  const outboxActive = job ? ["pending", "retry", "processing"].includes(job.status) : false;

  const elig = await checkEligibility(db, order.id);
  if (!elig.ok) {
    // Paid, but the files cannot go out (a draft release, no assets ...). Support must act; never show downloads.
    return done("fulfilment_unavailable", true);
  }

  let token = null;
  try {
    token = isRecovery
      ? await refreshTokenForRecovery(db, ctx.tokenSecret, {
          orderId: elig.order.id,
          productId: elig.order.productId,
          releaseId: elig.order.releaseId,
          now: ctx.now,
          ttlHours: ctx.downloadTtlHours ?? 72,
          maxDownloads: ctx.maxDownloads ?? 10,
        })
      : await getActiveToken(db, ctx.tokenSecret, order.id);
  } catch (err) {
    if (!(err instanceof TokenError)) throw err;
  }
  if (token && token.expiresAt > ctx.now.toISOString()) {
    const downloads: DownloadLink[] = elig.assets.map((a) => ({
      slug: a.slug,
      label: a.label,
      fileName: a.fileName,
      contentType: a.contentType,
      url: buildDownloadUrl(ctx.apiBaseUrl, token.token, a.slug),
    }));
    // Terminal for polling: the downloads exist. The email status is reported as of now.
    return done("fulfilment_ready", true, { ...email, downloads, downloadsExpireAt: token.expiresAt }, outboxActive);
  }

  if (job?.status === "failed") return done("fulfilment_delayed", true, email);
  if (job && (job.status === "processing" || job.status === "retry")) return done("fulfilment_processing", false, email, true);
  // Payment is confirmed; the job has not been picked up yet (or, for a very old paid order, never existed).
  return done("payment_verified", false, email, outboxActive);
}
