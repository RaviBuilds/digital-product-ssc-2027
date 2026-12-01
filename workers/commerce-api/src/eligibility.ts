/**
 * Phase 2D: the single place that decides whether an order's files may be delivered.
 *
 * It is re-evaluated from D1 every time it matters (before a fulfilment job runs, immediately before the email is sent,
 * and on every download), never cached in a token. It reads only the database. It does not call Razorpay: the payment
 * state was settled by the Phase 2C paths (verify, webhook, reconciliation) and refunds arrive through the refund webhook.
 *
 * The files an order is entitled to are the active assets of the release the order is PINNED to (orders.product_release_id).
 * Assets of a published release are immutable (database triggers), so that list is the purchased asset manifest.
 */

export interface ManifestAsset {
  id: string;
  slug: string;
  label: string;
  fileName: string;
  contentType: string;
  /** Server side only. Never put this in a response, a log line or an email. */
  r2Key: string;
  sortOrder: number;
  sizeBytes: number | null;
  sha256: string | null;
}

export interface EligibleOrder {
  id: string;
  reference: string;
  productId: string;
  productSlug: string;
  productName: string;
  productConfigJson: string;
  releaseId: string;
  releaseVersion: string;
  customerEmail: string;
  amountPaise: number;
  currency: string;
  paidAt: string | null;
}

export type IneligibleCode =
  | "order_not_found"
  | "order_not_paid"
  | "order_refunded"
  | "payment_not_captured"
  | "payment_refunded"
  | "product_invalid"
  | "release_missing"
  | "release_not_deliverable"
  | "release_version_mismatch"
  | "no_assets";

export type Eligibility =
  | { ok: true; order: EligibleOrder; assets: ManifestAsset[] }
  | { ok: false; code: IneligibleCode };

/** A refund means access must stop and queued email must be cancelled. Everything else is a hold that needs an operator. */
export const isRefundCode = (c: IneligibleCode): boolean => c === "order_refunded" || c === "payment_refunded";

interface OrderJoinRow {
  id: string;
  order_reference: string;
  status: string;
  product_id: string;
  product_slug: string;
  release_version: string;
  product_release_id: string | null;
  customer_email: string;
  amount_paise: number;
  currency: string;
  paid_at: string | null;
  p_id: string | null;
  p_slug: string | null;
  p_name: string | null;
  p_config: string | null;
  r_id: string | null;
  r_product_id: string | null;
  r_version: string | null;
  r_status: string | null;
}

interface AssetRow {
  id: string;
  slug: string;
  label: string;
  file_name: string;
  content_type: string;
  r2_key: string;
  sort_order: number;
  size_bytes: number | null;
  sha256: string | null;
}

/** Releases that may be delivered: published, or superseded by a newer release but still owed to the people who bought it. A draft never is. */
export const DELIVERABLE_RELEASE_STATUSES = ["published", "superseded"] as const;

export async function checkEligibility(db: D1Database, orderId: string): Promise<Eligibility> {
  const o = await db
    .prepare(
      `SELECT o.id, o.order_reference, o.status, o.product_id, o.product_slug, o.release_version, o.product_release_id,
              o.customer_email, o.amount_paise, o.currency, o.paid_at,
              p.id AS p_id, p.slug AS p_slug, p.name AS p_name, p.config_json AS p_config,
              r.id AS r_id, r.product_id AS r_product_id, r.version AS r_version, r.status AS r_status
       FROM orders o
       LEFT JOIN products p ON p.id = o.product_id
       LEFT JOIN product_releases r ON r.id = o.product_release_id
       WHERE o.id = ?`,
    )
    .bind(orderId)
    .first<OrderJoinRow>();
  if (!o) return { ok: false, code: "order_not_found" };

  if (o.status === "refunded") return { ok: false, code: "order_refunded" };
  if (o.status !== "paid") return { ok: false, code: "order_not_paid" };

  const { results: payments } = await db
    .prepare("SELECT status, amount_paise, amount_refunded_paise FROM payments WHERE order_id = ?")
    .bind(o.id)
    .all<{ status: string; amount_paise: number; amount_refunded_paise: number }>();
  if (payments.some((p) => p.status === "refunded" || p.amount_refunded_paise >= p.amount_paise)) {
    return { ok: false, code: "payment_refunded" };
  }
  // A partial refund leaves the payment partially_refunded and access in place (policy: see the Phase 2D report).
  if (!payments.some((p) => p.status === "captured" || p.status === "partially_refunded")) {
    return { ok: false, code: "payment_not_captured" };
  }

  if (!o.p_id || o.p_slug !== o.product_slug) return { ok: false, code: "product_invalid" };

  if (!o.product_release_id || !o.r_id) return { ok: false, code: "release_missing" };
  if (o.r_product_id !== o.product_id) return { ok: false, code: "product_invalid" };
  if (o.r_version !== o.release_version) return { ok: false, code: "release_version_mismatch" };
  if (!(DELIVERABLE_RELEASE_STATUSES as readonly string[]).includes(o.r_status ?? "")) {
    return { ok: false, code: "release_not_deliverable" };
  }

  const { results: assets } = await db
    .prepare(
      `SELECT id, slug, label, file_name, content_type, r2_key, sort_order, size_bytes, sha256
       FROM product_assets WHERE release_id = ? AND active = 1 ORDER BY sort_order, slug`,
    )
    .bind(o.r_id)
    .all<AssetRow>();
  if (assets.length === 0) return { ok: false, code: "no_assets" };

  return {
    ok: true,
    order: {
      id: o.id,
      reference: o.order_reference,
      productId: o.product_id,
      productSlug: o.product_slug,
      productName: o.p_name ?? "",
      productConfigJson: o.p_config ?? "{}",
      releaseId: o.r_id,
      releaseVersion: o.r_version ?? "",
      customerEmail: o.customer_email,
      amountPaise: o.amount_paise,
      currency: o.currency,
      paidAt: o.paid_at,
    },
    assets: assets.map((a) => ({
      id: a.id,
      slug: a.slug,
      label: a.label,
      fileName: a.file_name,
      contentType: a.content_type,
      r2Key: a.r2_key,
      sortOrder: a.sort_order,
      sizeBytes: a.size_bytes,
      sha256: a.sha256,
    })),
  };
}
