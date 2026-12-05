/**
 * Phase 2D: download tokens.
 *
 * Design:
 *  - One ACTIVE (not revoked) token per order, enforced by a partial unique index. Creating it is idempotent.
 *  - The token is 256 bits: HMAC-SHA-256(DOWNLOAD_TOKEN_SECRET, "download-token:v1:" + tokenRowId), hex encoded.
 *    The row id is 256 random bits from the CSPRNG (96 bits for rows issued before Phase 2D.1) and the HMAC key is a Worker secret, so the token cannot be guessed
 *    or computed from anything stored in D1.
 *  - D1 stores only a SECOND keyed hash of the token (token_hash). The plaintext is never stored. Because the token is a
 *    function of the row id and the secret, the Worker can show the same links again (success page, retried email)
 *    without a second token and without storing the plaintext.
 *  - Consequence: rotating DOWNLOAD_TOKEN_SECRET invalidates every issued token. Operators then reissue (see the report).
 *  - A token is bound to an order, a product and a release. What it may fetch is decided at download time from the
 *    order's pinned release manifest. A full refund revokes it (paymentCore REVOKE_TOKENS_ON_FULL_REFUND).
 */
import { hmacHex, randomId } from "./security";

/** 256 bits of CSPRNG entropy in the row id that every token is derived from. Rows issued before Phase 2D.1 have 96 bits and keep working. */
export const TOKEN_ROW_ID_BYTES = 32;

export const DOWNLOAD_TOKEN_FORMAT = /^[0-9a-f]{64}$/;

export const deriveDownloadToken = (secret: string, tokenRowId: string): Promise<string> =>
  hmacHex(secret, `download-token:v1:${tokenRowId}`);

export const hashDownloadToken = (secret: string, token: string): Promise<string> =>
  hmacHex(secret, `download-token-hash:v1:${token}`);

export interface ActiveToken {
  id: string;
  /** Plaintext token, derived on demand. Never log it, store it or return it except to the buyer. */
  token: string;
  expiresAt: string;
  maxDownloads: number;
  downloadCount: number;
}

interface TokenRow {
  id: string;
  token_hash: string;
  expires_at: string;
  max_downloads: number;
  download_count: number;
}

export class TokenError extends Error {
  constructor(readonly code: "token_secret_mismatch" | "token_secret_missing" | "token_not_created") {
    super(code);
    this.name = "TokenError";
  }
}

async function loadActive(db: D1Database, orderId: string): Promise<TokenRow | null> {
  return db
    .prepare("SELECT id, token_hash, expires_at, max_downloads, download_count FROM download_tokens WHERE order_id = ? AND revoked_at IS NULL")
    .bind(orderId)
    .first<TokenRow>();
}

async function toActive(secret: string, row: TokenRow): Promise<ActiveToken> {
  const token = await deriveDownloadToken(secret, row.id);
  // If the secret was rotated, the stored hash no longer matches. Refuse rather than email a dead link.
  if ((await hashDownloadToken(secret, token)) !== row.token_hash) throw new TokenError("token_secret_mismatch");
  return { id: row.id, token, expiresAt: row.expires_at, maxDownloads: row.max_downloads, downloadCount: row.download_count };
}

/** Returns the order's active token if there is one. Never creates. */
export async function getActiveToken(db: D1Database, secret: string, orderId: string): Promise<ActiveToken | null> {
  if (!secret) throw new TokenError("token_secret_missing");
  const row = await loadActive(db, orderId);
  return row ? toActive(secret, row) : null;
}

/**
 * Returns the order's active token, creating it exactly once. Safe to call concurrently and repeatedly: the insert is
 * conditional on the order being paid and on there being no active token, and a concurrent loser re-reads the winner.
 */
export async function ensureActiveToken(
  db: D1Database,
  secret: string,
  args: { orderId: string; productId: string; releaseId: string; now: Date; ttlHours: number; maxDownloads: number },
): Promise<ActiveToken> {
  if (!secret) throw new TokenError("token_secret_missing");
  const existing = await loadActive(db, args.orderId);
  if (existing) return toActive(secret, existing);

  const id = randomId("dlt", TOKEN_ROW_ID_BYTES);
  const token = await deriveDownloadToken(secret, id);
  const nowIso = args.now.toISOString();
  await db
    .prepare(
      `INSERT INTO download_tokens (id, order_id, product_id, release_id, token_hash, expires_at, max_downloads, download_count, created_at)
       SELECT ?1, o.id, o.product_id, ?3, ?4, ?5, ?6, 0, ?7 FROM orders o WHERE o.id = ?2 AND o.status = 'paid'
       ON CONFLICT DO NOTHING`,
    )
    .bind(
      id,
      args.orderId,
      args.releaseId,
      await hashDownloadToken(secret, token),
      new Date(args.now.getTime() + args.ttlHours * 3600_000).toISOString(),
      args.maxDownloads,
      nowIso,
    )
    .run();

  const row = await loadActive(db, args.orderId);
  if (!row) throw new TokenError("token_not_created");
  return toActive(secret, row);
}

/**
 * Used when the buyer reopens the order with the long-lived recovery token. Returns an ACTIVE download token that is good for a
 * fresh `ttlHours` window, so the files stay reachable all exam season while each download link is still short lived.
 *
 *  - No active token yet: create it (same conditional insert as fulfilment, only for a paid order).
 *  - Some file's allowance is used up: rotate. The old token is revoked (reason 'recovery_refresh') and a new one is issued with fresh
 *    per-file counters, linked through reissued_from_id. Nothing is deleted. A concurrent rotation loses on the one-active-token
 *    unique index, rolls back, and re-reads the winner.
 *  - Otherwise, if less than `ttlHours` remains: extend the expiry in place. An unexpired emailed link therefore keeps working too.
 *
 * The caller has already checked eligibility (paid, captured, not refunded, release deliverable); a revoked token is never revived.
 */
export async function refreshTokenForRecovery(
  db: D1Database,
  secret: string,
  args: { orderId: string; productId: string; releaseId: string; now: Date; ttlHours: number; maxDownloads: number },
): Promise<ActiveToken> {
  if (!secret) throw new TokenError("token_secret_missing");
  const row = await loadActive(db, args.orderId);
  if (!row) return ensureActiveToken(db, secret, args);

  const nowIso = args.now.toISOString();
  const newExpiry = new Date(args.now.getTime() + args.ttlHours * 3600_000).toISOString();

  const exhausted = await db
    .prepare("SELECT 1 AS hit FROM download_asset_counts WHERE token_id = ? AND download_count >= ? LIMIT 1")
    .bind(row.id, row.max_downloads)
    .first<{ hit: number }>();

  if (exhausted) {
    const id = randomId("dlt", TOKEN_ROW_ID_BYTES);
    const token = await deriveDownloadToken(secret, id);
    try {
      await db.batch([
        db
          .prepare("UPDATE download_tokens SET revoked_at = ?2, revoked_reason = 'recovery_refresh' WHERE id = ?1 AND revoked_at IS NULL")
          .bind(row.id, nowIso),
        db
          .prepare(
            `INSERT INTO download_tokens (id, order_id, product_id, release_id, token_hash, expires_at, max_downloads, download_count, reissued_from_id, created_at)
             SELECT ?1, o.id, o.product_id, ?3, ?4, ?5, ?6, 0, ?7, ?8 FROM orders o WHERE o.id = ?2 AND o.status = 'paid'`,
          )
          .bind(id, args.orderId, args.releaseId, await hashDownloadToken(secret, token), newExpiry, args.maxDownloads, row.id, nowIso),
      ]);
    } catch (err) {
      if (!/UNIQUE|constraint/i.test(String((err as Error)?.message))) throw err;
      // A concurrent request rotated first; its token is the active one now.
    }
  } else if (row.expires_at < newExpiry) {
    await db
      .prepare("UPDATE download_tokens SET expires_at = ?2 WHERE id = ?1 AND revoked_at IS NULL AND expires_at < ?2")
      .bind(row.id, newExpiry)
      .run();
  }

  const fresh = await loadActive(db, args.orderId);
  if (!fresh) throw new TokenError("token_not_created");
  return toActive(secret, fresh);
}

/** The customer-facing download URL. The Worker origin is configuration (PUBLIC_API_BASE_URL), never taken from a request header. */
export const buildDownloadUrl = (apiBaseUrl: string, token: string, assetSlug: string): string =>
  `${apiBaseUrl.replace(/\/+$/, "")}/v1/download/${token}/${assetSlug}`;
