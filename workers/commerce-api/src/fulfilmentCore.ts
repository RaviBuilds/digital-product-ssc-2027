/**
 * Phase 2D: SQL for the fulfilment outbox that both the Worker and the operator CLI (scripts/fulfilment-admin.mjs)
 * run. No imports, so Node can execute it directly (type stripping), exactly like paymentCore.ts.
 */
import type { Stmt } from "./paymentCore";

/** Claims due jobs and returns them. One UPDATE statement, so two workers can never claim the same row. */
export const CLAIM_JOBS = `UPDATE fulfilment_jobs
SET status = 'processing', attempts = attempts + 1, locked_until = ?2, lock_owner = ?3, updated_at = ?1
WHERE id IN (
  SELECT id FROM fulfilment_jobs
  WHERE ((status IN ('pending', 'retry') AND next_attempt_at <= ?1) OR (status = 'processing' AND locked_until <= ?1))
    AND attempts < ?4 AND (?5 IS NULL OR order_id = ?5)
  ORDER BY next_attempt_at LIMIT ?6
)
AND ((status IN ('pending', 'retry') AND next_attempt_at <= ?1) OR (status = 'processing' AND locked_until <= ?1))
RETURNING id, order_id, job_type, job_key, refund_id, attempts, idempotency_epoch`;

/** A job whose attempts are used up (including one whose worker died mid-attempt) becomes failed. The order stays paid. */
export const FAIL_EXHAUSTED_JOBS = `UPDATE fulfilment_jobs
SET status = 'failed', last_error_code = COALESCE(last_error_code, 'max_attempts_exceeded'), locked_until = NULL, lock_owner = NULL, updated_at = ?1
WHERE attempts >= ?2 AND (status IN ('pending', 'retry') OR (status = 'processing' AND locked_until <= ?1))`;

export const MARK_JOB_SENT = `UPDATE fulfilment_jobs
SET status = 'sent', provider_message_id = ?2, attachment_mode = ?3, sent_at = ?4, last_error_code = NULL,
    locked_until = NULL, lock_owner = NULL, updated_at = ?4
WHERE id = ?1 AND status = 'processing'`;

/** `?2` is 'retry' or 'failed' or 'cancelled'. Only a job that is still processing can be moved, so a refund cancel is never overwritten. */
export const MARK_JOB_OUTCOME = `UPDATE fulfilment_jobs
SET status = ?2, last_error_code = ?3, next_attempt_at = ?4, locked_until = NULL, lock_owner = NULL, updated_at = ?5
WHERE id = ?1 AND status = 'processing'`;

// ------------------------------------------------------------------------------------------------ operator actions

/** Puts a FAILED job back in the queue. Same idempotency epoch by default, so a repeat inside Resend's 24 hour window cannot duplicate. */
export const REQUEUE_FAILED_JOB = `UPDATE fulfilment_jobs
SET status = 'pending', attempts = 0, next_attempt_at = ?2, last_error_code = NULL, locked_until = NULL, lock_owner = NULL,
    idempotency_epoch = idempotency_epoch + ?3, updated_at = ?2
WHERE id = ?1 AND status = 'failed'
  AND (job_type = 'refund_confirmation' OR EXISTS (SELECT 1 FROM orders o WHERE o.id = fulfilment_jobs.order_id AND o.status = 'paid'))`;

/** Revokes the order's active token (lost link, or allowance used up). The next job run mints a replacement. */
export const REVOKE_ACTIVE_TOKEN_FOR_REISSUE = `UPDATE download_tokens SET revoked_at = ?2, revoked_reason = 'reissued'
WHERE order_id = ?1 AND revoked_at IS NULL
  AND EXISTS (SELECT 1 FROM orders o WHERE o.id = ?1 AND o.status = 'paid')`;

/**
 * An operator-requested email for an already paid order. Its key is unique per request, so the provider sees a new
 * idempotency key and a second email is sent on purpose. Refused for an order that is not paid or whose release is a draft.
 */
export const INSERT_OPERATOR_RESEND_JOB = `INSERT INTO fulfilment_jobs (id, order_id, job_type, job_key, status, attempts, next_attempt_at, created_at, updated_at)
SELECT 'job_' || lower(hex(randomblob(12))), o.id, 'operator_resend', 'operator_resend:' || o.id || ':' || ?3, 'pending', 0, ?2, ?2, ?2
FROM orders o
JOIN product_releases r ON r.id = o.product_release_id AND r.product_id = o.product_id AND r.version = o.release_version
WHERE o.id = ?1 AND o.status = 'paid' AND r.status IN ('published', 'superseded')
  AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('captured', 'partially_refunded'))
ON CONFLICT DO NOTHING`;

export const reissueStatements = (orderId: string, now: string, requestId: string): Stmt[] => [
  { sql: REVOKE_ACTIVE_TOKEN_FOR_REISSUE, params: [orderId, now] },
  { sql: INSERT_OPERATOR_RESEND_JOB, params: [orderId, now, requestId] },
];

export const resendStatements = (orderId: string, now: string, requestId: string): Stmt[] => [
  { sql: INSERT_OPERATOR_RESEND_JOB, params: [orderId, now, requestId] },
];
