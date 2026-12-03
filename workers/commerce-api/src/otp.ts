/**
 * Email OTP lifecycle.
 *
 *  send:   limits -> generate -> email -> (atomically) invalidate older active OTPs + store hash
 *  verify: limits -> atomic attempt increment -> constant-time compare -> atomic verified_at + token hash
 *  consume (used by Phase 2B order creation): atomic single use of the verification
 *
 * Plaintext OTPs exist only in memory and in the email. They are never stored, logged or returned.
 */
import { EmailDeliveryError, type EmailProvider } from "./email";
import { summarize } from "./resendClient";
import { prune, release, tryConsume } from "./rateLimit";
import { generateOtp, hmacHex, hmacMatches, randomId, randomToken } from "./security";

export const LIMITS = {
  resendCooldownMs: 60_000,
  sendPerEmail: { limit: 5, windowMs: 3_600_000 },
  sendPerIp: { limit: 20, windowMs: 3_600_000 },
  verifyPerIp: { limit: 30, windowMs: 900_000 },
  /** How long a verified email stays usable for order creation. */
  verificationTtlMs: 30 * 60_000,
} as const;

export interface OtpContext {
  db: D1Database;
  secret: string;
  ttlMinutes: number;
  maxAttempts: number;
  now: Date;
  emailProvider: EmailProvider;
}

export interface ProductRef {
  id: string;
  name: string;
  sender: { fromAddress: string; replyTo: string };
}

export type SendResult =
  | { ok: true; expiresInSeconds: number; resendAfterSeconds: number }
  | { ok: false; code: "rate_limited" | "otp_cooldown"; retryAfterSeconds: number }
  | { ok: false; code: "email_delivery_failed" };

export type VerifyResult =
  | { ok: true; verificationToken: string; expiresInSeconds: number }
  | { ok: false; code: "otp_invalid"; attemptsRemaining?: number }
  | { ok: false; code: "otp_expired" | "otp_attempts_exceeded" }
  | { ok: false; code: "rate_limited"; retryAfterSeconds: number };

const ACTIVE = "verified_at IS NULL AND consumed_at IS NULL AND invalidated_at IS NULL";

export const hashIp = (secret: string, ip: string) => hmacHex(secret, `ip:${ip}`);
const otpMessage = (productId: string, email: string, otp: string) => `otp:${productId}:${email}:${otp}`;

export async function sendOtp(
  ctx: OtpContext,
  product: ProductRef,
  email: string,
  ipHash: string,
): Promise<SendResult> {
  const { db, secret, now } = ctx;
  await prune(db, now);

  const emailKey = await hmacHex(secret, `email:${product.id}:${email}`);

  // Limits are enforced here, in the Worker. The frontend countdown is only a convenience.
  const ip = await tryConsume(db, "otp_send_ip", ipHash, LIMITS.sendPerIp.limit, LIMITS.sendPerIp.windowMs, now);
  if (!ip.ok) return { ok: false, code: "rate_limited", retryAfterSeconds: ip.retryAfterSeconds };
  const perEmail = await tryConsume(db, "otp_send_email", emailKey, LIMITS.sendPerEmail.limit, LIMITS.sendPerEmail.windowMs, now);
  if (!perEmail.ok) return { ok: false, code: "rate_limited", retryAfterSeconds: perEmail.retryAfterSeconds };
  const cooldown = await tryConsume(db, "otp_cooldown", emailKey, 1, LIMITS.resendCooldownMs, now);
  if (!cooldown.ok) return { ok: false, code: "otp_cooldown", retryAfterSeconds: cooldown.retryAfterSeconds };

  const otp = generateOtp();
  const otpHash = await hmacHex(secret, otpMessage(product.id, email, otp));
  const logId = randomId("eml");
  const iso = now.toISOString();

  let messageId: string | null;
  try {
    ({ messageId } = await ctx.emailProvider.sendOtp({
      to: email,
      from: product.sender.fromAddress,
      replyTo: product.sender.replyTo,
      otp,
      ttlMinutes: ctx.ttlMinutes,
    }));
  } catch (err) {
    // The provider rejected the message: no OTP is stored, so nothing is "successfully sent".
    // The cooldown slot is returned so the customer can retry straight away.
    await release(db, cooldown.eventId);
    // Safe diagnostics only: classification, HTTP status, Resend error name, redacted message, request id.
    // Never the OTP, the API key, an Authorization header, a message body or the recipient address.
    const failure = err instanceof EmailDeliveryError ? err.detail : null;
    const summary = failure ? summarize(failure) : "kind=unexpected error=non-provider exception";
    await db
      .prepare(
        `INSERT INTO email_delivery_logs (id, product_id, kind, to_email, status, attempts, last_error, provider_response, created_at, updated_at)
         VALUES (?, ?, 'otp', ?, 'failed', 1, ?, ?, ?, ?)`,
      )
      .bind(logId, product.id, email, summary.slice(0, 200), failure ? JSON.stringify(failure).slice(0, 600) : null, iso, iso)
      .run();
    console.error(`[otp] email_delivery_failed ${summary}`);
    return { ok: false, code: "email_delivery_failed" };
  }

  const expiresAt = new Date(now.getTime() + ctx.ttlMinutes * 60_000).toISOString();
  // One atomic batch: older active OTPs for this email+product die as the new one is stored.
  await db.batch([
    db
      .prepare(`UPDATE email_verifications SET invalidated_at = ?1 WHERE product_id = ?2 AND email = ?3 AND ${ACTIVE}`)
      .bind(iso, product.id, email),
    db
      .prepare(
        `INSERT INTO email_verifications (id, product_id, email, otp_hash, attempts, max_attempts, expires_at, request_ip_hash, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      )
      .bind(randomId("otp"), product.id, email, otpHash, ctx.maxAttempts, expiresAt, ipHash, iso),
    db
      .prepare(
        `INSERT INTO email_delivery_logs (id, product_id, kind, to_email, status, attempts, provider_message_id, created_at, updated_at)
         VALUES (?, ?, 'otp', ?, 'sent', 1, ?, ?, ?)`,
      )
      .bind(logId, product.id, email, messageId, iso, iso),
  ]);

  return {
    ok: true,
    expiresInSeconds: ctx.ttlMinutes * 60,
    resendAfterSeconds: LIMITS.resendCooldownMs / 1000,
  };
}

export async function verifyOtp(
  ctx: OtpContext,
  product: ProductRef,
  email: string,
  otp: string,
  ipHash: string,
): Promise<VerifyResult> {
  const { db, secret, now } = ctx;
  const iso = now.toISOString();

  const ip = await tryConsume(db, "otp_verify_ip", ipHash, LIMITS.verifyPerIp.limit, LIMITS.verifyPerIp.windowMs, now);
  if (!ip.ok) return { ok: false, code: "rate_limited", retryAfterSeconds: ip.retryAfterSeconds };

  // Latest active OTP for exactly this product and email. Another product's OTP can never match.
  const current = await db
    .prepare(
      `SELECT id, expires_at, attempts, max_attempts FROM email_verifications
       WHERE product_id = ? AND email = ? AND ${ACTIVE}
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .bind(product.id, email)
    .first<{ id: string; expires_at: string; attempts: number; max_attempts: number }>();
  if (!current) return { ok: false, code: "otp_invalid" };

  if (current.expires_at <= iso) {
    await db.prepare(`UPDATE email_verifications SET invalidated_at = ? WHERE id = ? AND ${ACTIVE}`).bind(iso, current.id).run();
    return { ok: false, code: "otp_expired" };
  }
  if (current.attempts >= current.max_attempts) return { ok: false, code: "otp_attempts_exceeded" };

  // Atomic attempt counter: concurrent guesses cannot exceed max_attempts.
  const bumped = await db
    .prepare(
      `UPDATE email_verifications SET attempts = attempts + 1
       WHERE id = ?1 AND ${ACTIVE} AND expires_at > ?2 AND attempts < max_attempts
       RETURNING otp_hash, attempts, max_attempts`,
    )
    .bind(current.id, iso)
    .all<{ otp_hash: string; attempts: number; max_attempts: number }>();
  const row = bumped.results[0];
  if (!row) return { ok: false, code: "otp_invalid" };

  const matches = await hmacMatches(secret, otpMessage(product.id, email, otp), row.otp_hash);
  if (!matches) {
    const remaining = row.max_attempts - row.attempts;
    if (remaining <= 0) {
      await db.prepare(`UPDATE email_verifications SET invalidated_at = ? WHERE id = ? AND ${ACTIVE}`).bind(iso, current.id).run();
      return { ok: false, code: "otp_attempts_exceeded" };
    }
    return { ok: false, code: "otp_invalid", attemptsRemaining: remaining };
  }

  const token = randomToken();
  const tokenHash = await hmacHex(secret, `vtoken:${token}`);
  // Only one of several simultaneous correct submissions can flip verified_at from NULL.
  const won = await db
    .prepare(
      `UPDATE email_verifications SET verified_at = ?1, verification_token_hash = ?2
       WHERE id = ?3 AND ${ACTIVE} AND expires_at > ?1`,
    )
    .bind(iso, tokenHash, current.id)
    .run();
  if (won.meta.changes !== 1) return { ok: false, code: "otp_invalid" };

  // Any other still-active OTPs for this email are now useless.
  await db
    .prepare(`UPDATE email_verifications SET invalidated_at = ?1 WHERE product_id = ?2 AND email = ?3 AND id != ?4 AND ${ACTIVE}`)
    .bind(iso, product.id, email, current.id)
    .run();

  return { ok: true, verificationToken: token, expiresInSeconds: LIMITS.verificationTtlMs / 1000 };
}

/**
 * Server-side proof of verification for Phase 2B order creation. Atomically marks the verification
 * consumed, so it works exactly once, only for the same product and email, and only while fresh.
 * A frontend "verified" flag is never consulted.
 */
export async function consumeVerification(
  db: D1Database,
  secret: string,
  args: { token: string; productId: string; email: string; now: Date },
): Promise<boolean> {
  const tokenHash = await hmacHex(secret, `vtoken:${args.token}`);
  const iso = args.now.toISOString();
  const freshAfter = new Date(args.now.getTime() - LIMITS.verificationTtlMs).toISOString();
  const res = await db
    .prepare(
      `UPDATE email_verifications SET consumed_at = ?1
       WHERE verification_token_hash = ?2 AND product_id = ?3 AND email = ?4
         AND verified_at IS NOT NULL AND verified_at > ?5
         AND consumed_at IS NULL AND invalidated_at IS NULL`,
    )
    .bind(iso, tokenHash, args.productId, args.email, freshAfter)
    .run();
  return res.meta.changes === 1;
}
