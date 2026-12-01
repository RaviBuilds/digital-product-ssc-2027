/**
 * D1-backed rate limiting enforced inside the Worker.
 * `tryConsume` is a single INSERT ... SELECT ... WHERE count < limit statement, so two
 * simultaneous requests cannot both take the last slot.
 */
import { randomId } from "./security";

export type RateResult =
  | { ok: true; eventId: string }
  | { ok: false; retryAfterSeconds: number };

export async function tryConsume(
  db: D1Database,
  bucket: string,
  keyHash: string,
  limit: number,
  windowMs: number,
  now: Date,
): Promise<RateResult> {
  const id = randomId("rl");
  const since = new Date(now.getTime() - windowMs).toISOString();
  const res = await db
    .prepare(
      `INSERT INTO rate_limit_events (id, bucket, key_hash, created_at)
       SELECT ?1, ?2, ?3, ?4
       WHERE (SELECT count(*) FROM rate_limit_events WHERE bucket = ?2 AND key_hash = ?3 AND created_at > ?5) < ?6`,
    )
    .bind(id, bucket, keyHash, now.toISOString(), since, limit)
    .run();
  if (res.meta.changes === 1) return { ok: true, eventId: id };

  const oldest = await db
    .prepare("SELECT min(created_at) AS t FROM rate_limit_events WHERE bucket = ? AND key_hash = ? AND created_at > ?")
    .bind(bucket, keyHash, since)
    .first<{ t: string | null }>();
  const freeAt = oldest?.t ? new Date(oldest.t).getTime() + windowMs : now.getTime() + windowMs;
  return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((freeAt - now.getTime()) / 1000)) };
}

/** Give back a slot, e.g. the resend cooldown when the email provider rejected the message. */
export async function release(db: D1Database, eventId: string): Promise<void> {
  await db.prepare("DELETE FROM rate_limit_events WHERE id = ?").bind(eventId).run();
}

/** Housekeeping: drop events older than a day. */
export async function prune(db: D1Database, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  await db.prepare("DELETE FROM rate_limit_events WHERE created_at < ?").bind(cutoff).run();
}
