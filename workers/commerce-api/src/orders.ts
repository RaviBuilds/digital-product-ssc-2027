/**
 * Phase 2B: server-side order creation and the (untrusted) payment callback.
 *
 * createOrder flow (all checks run here; nothing from the browser is trusted for money or consent):
 *   1. Validate the request (schema: phone required and normalised to +91XXXXXXXXXX, email optional). There is NO pre-payment
 *      email OTP. Abuse protection is the per-IP rate limit, the idempotency key and the strict body schema.
 *   2. If an order already exists for this idempotency key, resume it (retry safety). Same key + different phone/email = conflict.
 *   3. Otherwise insert the local order (a unique index on idempotency_key means one key can never yield two orders, even under
 *      concurrency). An order without an email stores customer_email = "" (the column is NOT NULL on the live table).
 *   4. Create the Razorpay order (receipt = our order reference). Amount and currency come from D1.
 *   5. If Razorpay times out or fails, the local order is kept with razorpay_order_id NULL. A retry with
 *      the same key finds it, asks Razorpay for an order with that receipt (reconciliation), and only
 *      creates a new one if none exists.
 *
 * The callback endpoint only records what the browser claims. It never marks an order paid.
 */
import type { CreateOrderResponse, PaymentCallbackResponse, PublicProduct } from "@phixl/shared-types";
import { RazorpayError, type RazorpayClient, type RazorpayOrder } from "./razorpay";
import { tryConsume } from "./rateLimit";
import { hmacHex, randomId } from "./security";

/** Version of the Terms and Refund Policy shown at checkout. Bump when either document changes. */
export const POLICY_VERSION = "terms-refund-v2";

/** The order-status capability token is short lived. After this the customer relies on the emailed download links. */
export const STATUS_TOKEN_TTL_MS = 24 * 3600_000;

/**
 * The status token is 256 bits: HMAC-SHA-256(OTP_HASH_SECRET, "order-status-token:v1:" + orderId), hex. The order id is 256
 * random bits (96 for orders created before Phase 2D.1, which keep working) and the key is a Worker secret, so the token cannot be guessed or computed from stored data. Because it is a
 * function of the order, a retried POST /v1/orders returns the SAME token (no rotation race between two tabs or a double
 * click), and D1 still holds only a second keyed hash of it plus an expiry.
 */
export const deriveStatusToken = (secret: string, orderId: string) => hmacHex(secret, `order-status-token:v1:${orderId}`);
export const statusTokenHash = (secret: string, token: string) => hmacHex(secret, `order-status-hash:v1:${token}`);
export const STATUS_TOKEN_FORMAT = /^[0-9a-f]{64}$/;

export const ORDER_LIMITS = {
  createPerIp: { limit: 20, windowMs: 3600_000 },
  callbackPerIp: { limit: 60, windowMs: 15 * 60_000 },
} as const;

export interface Failure {
  ok: false;
  status: number;
  code: string;
  message: string;
  details?: unknown;
  retryAfterSeconds?: number;
}
export const fail = (status: number, code: string, message: string, extra: Partial<Failure> = {}): Failure => ({
  ok: false,
  status,
  code,
  message,
  ...extra,
});

export interface OrderContext {
  db: D1Database;
  secret: string;
  now: Date;
  razorpay: RazorpayClient;
  /** Public Razorpay key id (rzp_test_...). Safe to return to the browser. */
  keyId: string;
}

interface OrderRow {
  id: string;
  order_reference: string;
  product_id: string;
  customer_email: string;
  customer_phone: string | null;
  amount_paise: number;
  currency: string;
  status: string;
  razorpay_order_id: string | null;
  idempotency_key: string | null;
}

const ORDER_COLUMNS =
  "id, order_reference, product_id, customer_email, customer_phone, amount_paise, currency, status, razorpay_order_id, idempotency_key";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** `PHX-` + 20 random Crockford base32 characters (100 bits). Unguessable, and within Razorpay's 40-char receipt limit. */
export function newOrderReference(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return `PHX-${[...bytes].map((b) => CROCKFORD[b % 32]).join("")}`;
}

export const hashIpFor = (secret: string, ip: string) => hmacHex(secret, `ip:${ip}`);

export interface CreateOrderArgs {
  product: PublicProduct;
  /** Normalised `+91XXXXXXXXXX`. Required. */
  phone: string;
  /** Trimmed and lower-cased; "" when the buyer gave none. */
  email: string;
  idempotencyKey: string;
  origin: string | null;
  ipHash: string;
}

export async function createOrder(
  ctx: OrderContext,
  args: CreateOrderArgs,
): Promise<{ ok: true; checkout: CreateOrderResponse } | Failure> {
  const { db, now } = ctx;
  const { product, email, phone } = args;

  const limit = await tryConsume(db, "order_create_ip", args.ipHash, ORDER_LIMITS.createPerIp.limit, ORDER_LIMITS.createPerIp.windowMs, now);
  if (!limit.ok) {
    return fail(429, "rate_limited", "Too many requests. Please try again later.", {
      retryAfterSeconds: limit.retryAfterSeconds,
      details: { retryAfterSeconds: limit.retryAfterSeconds },
    });
  }

  // Retry safety: the same idempotency key always returns the same order (the unique index makes this hold under concurrency too).
  const existing = await findExisting(db, args.idempotencyKey);
  if (existing) return resume(ctx, product, args, existing);

  // The order is pinned to the exact release being sold: the current release, and only if it is published.
  // A draft release is never sold. Checked before anything is written.
  const release = await db
    .prepare("SELECT id, version FROM product_releases WHERE product_id = ? AND is_current = 1 AND status = 'published'")
    .bind(product.id)
    .first<{ id: string; version: string }>();
  if (!release || release.version !== product.currentRelease) {
    return fail(409, "release_unavailable", "This product is not available for purchase right now.");
  }

  const id = randomId("ord", 32); // 256 bits: the status token is derived from this id (see deriveStatusToken)
  const reference = newOrderReference();
  const iso = now.toISOString();
  const statusToken = await deriveStatusToken(ctx.secret, id);
  try {
    await db
      .prepare(
        `INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, customer_phone,
                             amount_paise, currency, status, source_origin, idempotency_key,
                             consent_accepted_at, consent_policy_version, created_at, updated_at,
                             product_release_id, status_token_hash, status_token_expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'INR', 'created', ?9, ?10, ?11, ?12, ?11, ?11, ?13, ?14, ?15)`,
      )
      .bind(
        id,
        reference,
        product.id,
        product.slug,
        release.version,
        email, // "" when the buyer gave no email
        phone,
        product.pricePaise, // from D1, never from the request
        args.origin,
        args.idempotencyKey,
        iso,
        POLICY_VERSION,
        release.id,
        await statusTokenHash(ctx.secret, statusToken),
        new Date(now.getTime() + STATUS_TOKEN_TTL_MS).toISOString(),
      )
      .run();
  } catch (err) {
    // The unique index on idempotency_key fired: a concurrent request with the same key won.
    if (/UNIQUE/i.test(String((err as Error)?.message))) {
      const winner = await findExisting(db, args.idempotencyKey);
      if (winner) return resume(ctx, product, args, winner);
      return fail(409, "idempotency_conflict", "This request key was already used for a different order.");
    }
    throw err;
  }

  const order = await db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`).bind(id).first<OrderRow>();
  if (!order) throw new Error("order vanished after insert");
  return completeRazorpayOrder(ctx, product, order, false, statusToken);
}

function findExisting(db: D1Database, key: string): Promise<OrderRow | null> {
  return db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE idempotency_key = ?1 LIMIT 1`).bind(key).first<OrderRow>();
}

/** A retry. The order must belong to this exact key, product, phone and email, otherwise it is a conflict. */
async function resume(
  ctx: OrderContext,
  product: PublicProduct,
  args: CreateOrderArgs,
  order: OrderRow,
): Promise<{ ok: true; checkout: CreateOrderResponse } | Failure> {
  if (
    order.idempotency_key !== args.idempotencyKey ||
    order.product_id !== product.id ||
    (order.customer_email ?? "") !== args.email ||
    (order.customer_phone ?? "") !== args.phone
  ) {
    return fail(409, "idempotency_conflict", "This request key was already used for a different order.");
  }
  if (order.status !== "created") {
    // A payment was already returned for this order (or it was closed). Do not reopen checkout.
    return fail(409, "order_not_payable", "This order can no longer be paid. Check its status.", {
      details: { orderReference: order.order_reference },
    });
  }
  // A retry gets the same status token back (it is derived from the order), with its expiry refreshed. Only while still payable.
  const statusToken = await refreshStatusToken(ctx, order.id);
  if (order.razorpay_order_id) return { ok: true, checkout: toCheckout(ctx, product, order, order.razorpay_order_id, statusToken) };
  return completeRazorpayOrder(ctx, product, order, true, statusToken);
}

async function refreshStatusToken(ctx: OrderContext, orderId: string): Promise<string> {
  const token = await deriveStatusToken(ctx.secret, orderId);
  await ctx.db
    .prepare("UPDATE orders SET status_token_hash = ?1, status_token_expires_at = ?2 WHERE id = ?3 AND status = 'created'")
    .bind(await statusTokenHash(ctx.secret, token), new Date(ctx.now.getTime() + STATUS_TOKEN_TTL_MS).toISOString(), orderId)
    .run();
  return token;
}
function toCheckout(ctx: OrderContext, product: PublicProduct, order: OrderRow, razorpayOrderId: string, statusToken: string): CreateOrderResponse {
  // Public information only: no secret, no internal ids, no verification data.
  return {
    orderReference: order.order_reference,
    razorpayOrderId,
    keyId: ctx.keyId,
    amountPaise: order.amount_paise,
    currency: "INR",
    productName: product.name,
    email: order.customer_email ?? "",
    phone: order.customer_phone ?? "",
    statusToken,
  };
}

function validForOrder(ro: RazorpayOrder, order: OrderRow): boolean {
  return ro.amount === order.amount_paise && ro.currency === "INR" && ro.receipt === order.order_reference;
}

/**
 * Attaches a Razorpay order to the local order.
 * `reconcile` = true when an earlier attempt may have created the order but we never saw the reply.
 */
async function completeRazorpayOrder(
  ctx: OrderContext,
  product: PublicProduct,
  order: OrderRow,
  reconcile: boolean,
  statusToken: string,
): Promise<{ ok: true; checkout: CreateOrderResponse } | Failure> {
  let ro: RazorpayOrder | null = null;
  try {
    if (reconcile) {
      ro = await ctx.razorpay.findOrderByReceipt(order.order_reference);
      if (ro && !validForOrder(ro, order)) throw new RazorpayError("invalid_response");
    }
    if (!ro) {
      ro = await ctx.razorpay.createOrder({
        amountPaise: order.amount_paise,
        receipt: order.order_reference,
        notes: {
          order_reference: order.order_reference,
          product_slug: product.slug,
          ...(order.customer_phone ? { phone: order.customer_phone } : {}),
          ...(order.customer_email ? { email: order.customer_email } : {}),
        },
      });
    }
  } catch (err) {
    const e = err instanceof RazorpayError ? err : new RazorpayError("network");
    // Only the kind, HTTP status and Razorpay error code are logged. No keys, bodies or customer data.
    console.error(`[orders] razorpay ${e.kind} status=${e.status ?? "-"} code=${e.providerCode ?? "-"} ref=${order.order_reference}`);
    // The local order is kept so the retry can reconcile it.
    const timeout = e.kind === "timeout" || e.kind === "network";
    return fail(
      timeout ? 504 : 502,
      timeout ? "payment_provider_timeout" : "payment_provider_error",
      "We could not start the payment. You have not been charged. Please try again.",
      { details: { retryable: true } },
    );
  }

  // Attach only if nobody else did. The loser of a race uses the winner's Razorpay order.
  await ctx.db
    .prepare("UPDATE orders SET razorpay_order_id = ?1, updated_at = ?2 WHERE id = ?3 AND razorpay_order_id IS NULL")
    .bind(ro.id, ctx.now.toISOString(), order.id)
    .run();
  const row = await ctx.db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`).bind(order.id).first<OrderRow>();
  if (!row?.razorpay_order_id) throw new Error("razorpay order id not stored");
  return { ok: true, checkout: toCheckout(ctx, product, row, row.razorpay_order_id, statusToken) };
}

export interface CallbackArgs {
  orderReference: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  ipHash: string;
}

/**
 * Records what Razorpay Checkout handed to the browser. This is a CLAIM, not proof:
 * the signature is stored unverified and the payment is flagged signature_verified = 0.
 * The order moves to 'pending' (never 'paid'). Phase 2C verifies the signature and fetches
 * the payment from Razorpay before anything is released.
 */
export async function recordPaymentCallback(
  ctx: Pick<OrderContext, "db" | "now">,
  args: CallbackArgs,
): Promise<{ ok: true; result: PaymentCallbackResponse } | Failure> {
  const { db, now } = ctx;
  const limit = await tryConsume(db, "payment_callback_ip", args.ipHash, ORDER_LIMITS.callbackPerIp.limit, ORDER_LIMITS.callbackPerIp.windowMs, now);
  if (!limit.ok) {
    return fail(429, "rate_limited", "Too many requests. Please try again later.", {
      retryAfterSeconds: limit.retryAfterSeconds,
      details: { retryAfterSeconds: limit.retryAfterSeconds },
    });
  }

  const order = await db
    .prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE order_reference = ?`)
    .bind(args.orderReference)
    .first<OrderRow>();
  // Same answer for an unknown reference and a mismatched Razorpay order id.
  if (!order || order.razorpay_order_id !== args.razorpayOrderId) {
    return fail(404, "order_not_found", "Order not found.");
  }

  const iso = now.toISOString();
  await db
    .prepare(
      `INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency,
                             signature_verified, callback_signature, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, 'callback_received', ?5, ?6, 0, ?7, ?8, ?8)
       ON CONFLICT (razorpay_payment_id) DO NOTHING`,
    )
    .bind(randomId("pay"), order.id, args.razorpayPaymentId, args.razorpayOrderId, order.amount_paise, order.currency, args.razorpaySignature, iso)
    .run();
  const payment = await db
    .prepare("SELECT order_id FROM payments WHERE razorpay_payment_id = ?")
    .bind(args.razorpayPaymentId)
    .first<{ order_id: string }>();
  if (!payment || payment.order_id !== order.id) {
    // The payment id is already attached to another order. Do not reveal which.
    return fail(409, "payment_conflict", "This payment could not be recorded.");
  }

  // created -> pending only. A later status (paid, failed, ...) is never overwritten from the browser.
  await db
    .prepare("UPDATE orders SET status = 'pending', updated_at = ?1 WHERE id = ?2 AND status = 'created'")
    .bind(iso, order.id)
    .run();

  return { ok: true, result: { received: true, orderReference: order.order_reference, verification: "pending" } };
}
