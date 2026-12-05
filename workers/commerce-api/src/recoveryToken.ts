/**
 * Long-lived order recovery token.
 *
 * Purpose: the buyer saves one link (WhatsApp "message yourself", bookmark) and can reopen all their files any time during the exam
 * season, even after the 72 hour download links in the confirmation email have expired. Opening it asks the Worker for the order,
 * and the Worker mints fresh short-lived download links (see refreshTokenForRecovery). The R2 bucket stays private.
 *
 * Format: `v1.<expiry unix seconds>.<hmac-sha256 hex>`. It is stateless: nothing is stored in D1.
 *   hmac = HMAC-SHA-256(DOWNLOAD_TOKEN_SECRET, "order-recovery:v1:<order reference>:<product slug>:<expiry>")
 * The token is bound to one order reference and one product slug, and the expiry is part of the signed message, so none of the three
 * can be changed without the secret. The server also caps the expiry at RECOVERY_TOKEN_EXPIRES_AT, so even a token minted with a later
 * expiry would be refused. Rotating DOWNLOAD_TOKEN_SECRET invalidates every recovery token (the same consequence as for download links).
 *
 * It grants read access to that one order's status and downloads, exactly like the 24 hour status token, and is refused for a refunded order's files
 * by the same eligibility checks.
 */
import { hmacHex, hmacMatches } from "./security";

/** 31 March 2027, 23:59:59 UTC. The end of the exam season this product serves. */
export const RECOVERY_TOKEN_EXPIRES_AT = "2027-03-31T23:59:59Z";
export const RECOVERY_TOKEN_EXPIRES_AT_SECONDS = Math.floor(Date.parse(RECOVERY_TOKEN_EXPIRES_AT) / 1000);

export const RECOVERY_TOKEN_FORMAT = /^v1\.(\d{9,11})\.([0-9a-f]{64})$/;

const message = (orderReference: string, productSlug: string, expirySeconds: number) =>
  `order-recovery:v1:${orderReference}:${productSlug}:${expirySeconds}`;

export async function signRecoveryToken(secret: string, orderReference: string, productSlug: string): Promise<string> {
  const exp = RECOVERY_TOKEN_EXPIRES_AT_SECONDS;
  return `v1.${exp}.${await hmacHex(secret, message(orderReference, productSlug, exp))}`;
}

/** True only for a well-formed, unexpired token whose signature matches this exact order reference and product slug. */
export async function verifyRecoveryToken(
  secret: string,
  orderReference: string,
  productSlug: string,
  token: string,
  now: Date,
): Promise<boolean> {
  if (!secret) return false;
  const m = RECOVERY_TOKEN_FORMAT.exec(token);
  if (!m) return false;
  const exp = Number(m[1]);
  if (exp > RECOVERY_TOKEN_EXPIRES_AT_SECONDS) return false;
  if (exp * 1000 <= now.getTime()) return false;
  return hmacMatches(secret, message(orderReference, productSlug, exp), m[2]);
}
