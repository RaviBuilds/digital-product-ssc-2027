/**
 * Phase 2D: GET /v1/download/:token/:assetSlug
 *
 * Streams a private R2 object through the Worker. The bucket has no public access and no R2 URL, key or credential ever
 * leaves the Worker. For EVERY request the database is consulted again:
 *   token known (by keyed hash) -> not revoked -> not expired -> allowance left FOR THAT ASSET (each asset has its own counter)
 *   -> order paid, payment captured and not refunded, product valid, release deliverable and matching the order
 *   -> the token is bound to this order's product and release
 *   -> the asset slug belongs to the order's pinned release (the purchased manifest)
 *   -> the R2 object exists (and has the recorded size)
 *   -> the allowance is consumed with ONE conditional UPDATE that re-checks revoked, expiry, count and order state.
 * The allowance is spent after the object is confirmed to exist, so a missing file does not burn a customer's downloads.
 *
 * The token and the order reference are never logged. Responses never carry an R2 key.
 */
import { checkEligibility, isRefundCode } from "./eligibility";
import { DOWNLOAD_TOKEN_FORMAT, hashDownloadToken } from "./downloadTokens";
import { tryConsume } from "./rateLimit";

export const DOWNLOAD_LIMIT = { limit: 300, windowMs: 15 * 60_000 } as const;
const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface DownloadContext {
  db: D1Database;
  files: R2Bucket;
  tokenSecret: string;
  now: Date;
  ipHash: string;
  cors: Record<string, string>;
}

const headers = (cors: Record<string, string>, extra: Record<string, string> = {}): Record<string, string> => ({
  ...cors,
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  ...extra,
});

function deny(ctx: DownloadContext, status: number, code: string, message: string, extra: Record<string, string> = {}): Response {
  console.warn(`[download] denied code=${code}`);
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: headers(ctx.cors, { "Content-Type": "application/json", ...extra }),
  });
}

/** ASCII fallback plus RFC 5987 filename*, so any file name in D1 is safe in a header. */
export function contentDisposition(fileName: string): string {
  const clean = fileName.replace(/[\r\n"\\/]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "_").slice(0, 200) || "download";
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_").replace(/%/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

/** Text types get an explicit charset so a browser that does open the file decodes it correctly. */
const withCharset = (contentType: string): string => (/^text\//i.test(contentType) && !/charset=/i.test(contentType) ? `${contentType}; charset=utf-8` : contentType);

interface TokenRow {
  id: string;
  order_id: string;
  product_id: string;
  release_id: string | null;
  expires_at: string;
  /** Downloads allowed per asset. */
  max_downloads: number;
  revoked_at: string | null;
}

/**
 * One conditional upsert on the per-asset counter. It re-checks everything that could have changed since the SELECT, including a
 * refund, and the allowance for THIS asset only. It RETURNs the new count when the download was counted and returns no row when any
 * condition failed. Do not test meta.changes instead: D1 counts the rows written by the total-maintaining triggers as well, so
 * it is not 1 for a counted download (a repeat download was refused with a 403 on staging because of that).
 */
const CONSUME_DOWNLOAD = `INSERT INTO download_asset_counts (token_id, asset_slug, download_count, last_downloaded_at)
SELECT ?1, ?3, 1, ?2
WHERE EXISTS (SELECT 1 FROM download_tokens t WHERE t.id = ?1 AND t.revoked_at IS NULL AND t.expires_at > ?2 AND t.max_downloads >= 1)
  AND EXISTS (SELECT 1 FROM orders o JOIN download_tokens t ON t.order_id = o.id WHERE t.id = ?1 AND o.status = 'paid')
  AND NOT EXISTS (SELECT 1 FROM payments p JOIN download_tokens t ON t.order_id = p.order_id WHERE t.id = ?1 AND p.status = 'refunded')
ON CONFLICT (token_id, asset_slug) DO UPDATE SET download_count = download_count + 1, last_downloaded_at = excluded.last_downloaded_at
WHERE download_count < (SELECT max_downloads FROM download_tokens WHERE id = excluded.token_id)
RETURNING download_count`;

export async function handleDownload(ctx: DownloadContext, token: string, assetSlug: string): Promise<Response> {
  const { db } = ctx;
  const nowIso = ctx.now.toISOString();

  // Reject malformed input before touching the database. The same answer as an unknown token.
  if (!DOWNLOAD_TOKEN_FORMAT.test(token) || !SLUG_FORMAT.test(assetSlug) || assetSlug.length > 64) {
    return deny(ctx, 404, "download_not_found", "This download link is not valid.");
  }

  const limit = await tryConsume(db, "download_ip", ctx.ipHash, DOWNLOAD_LIMIT.limit, DOWNLOAD_LIMIT.windowMs, ctx.now);
  if (!limit.ok) {
    return deny(ctx, 429, "rate_limited", "Too many requests. Please try again later.", { "Retry-After": String(limit.retryAfterSeconds) });
  }

  const row = await db
    .prepare("SELECT id, order_id, product_id, release_id, expires_at, max_downloads, revoked_at FROM download_tokens WHERE token_hash = ?")
    .bind(await hashDownloadToken(ctx.tokenSecret, token))
    .first<TokenRow>();
  if (!row) return deny(ctx, 404, "download_not_found", "This download link is not valid.");

  if (row.revoked_at) return deny(ctx, 403, "download_revoked", "This download link is no longer active.");
  if (row.expires_at <= nowIso) return deny(ctx, 410, "download_expired", "This download link has expired. Contact support to get a new one.");
  const elig = await checkEligibility(db, row.order_id);
  if (!elig.ok) {
    return isRefundCode(elig.code)
      ? deny(ctx, 403, "download_revoked", "This download link is no longer active.")
      : deny(ctx, 403, "download_not_available", "These files are not available for this order.");
  }
  // The token must be bound to the product and release the order is pinned to.
  if (row.product_id !== elig.order.productId || row.release_id !== elig.order.releaseId) {
    return deny(ctx, 403, "download_not_available", "These files are not available for this order.");
  }

  const asset = elig.assets.find((a) => a.slug === assetSlug);
  if (!asset) return deny(ctx, 404, "asset_not_found", "That file is not part of this purchase.");

  // Each asset has its own allowance: using up one file never affects the others.
  const used = await db
    .prepare("SELECT download_count FROM download_asset_counts WHERE token_id = ? AND asset_slug = ?")
    .bind(row.id, assetSlug)
    .first<{ download_count: number }>();
  if ((used?.download_count ?? 0) >= row.max_downloads) {
    return deny(ctx, 429, "download_limit_reached", "This file has reached its download limit. Contact support to get a new one.");
  }

  let object: R2ObjectBody | null;
  try {
    object = await ctx.files.get(asset.r2Key);
  } catch {
    object = null;
  }
  if (!object || (asset.sizeBytes !== null && object.size !== asset.sizeBytes)) {
    await object?.body.cancel().catch(() => undefined);
    return deny(ctx, 503, "file_unavailable", "This file is temporarily unavailable. Please try again later or contact support.", { "Retry-After": "300" });
  }

  const consumed = await db.prepare(CONSUME_DOWNLOAD).bind(row.id, nowIso, assetSlug).first<{ download_count: number }>();
  if (!consumed) {
    // Lost a race (refund, revocation or the last allowance went to another request). Do not stream.
    await object.body.cancel().catch(() => undefined);
    return deny(ctx, 403, "download_not_available", "These files are not available for this order.");
  }

  return new Response(object.body, {
    status: 200,
    headers: headers(ctx.cors, {
      "Content-Type": withCharset(asset.contentType),
      "Content-Disposition": contentDisposition(asset.fileName),
      "Content-Length": String(object.size),
      // A downloaded HTML file is never rendered from this origin; sandbox it anyway.
      "Content-Security-Policy": "default-src 'none'; sandbox",
    }),
  });
}
