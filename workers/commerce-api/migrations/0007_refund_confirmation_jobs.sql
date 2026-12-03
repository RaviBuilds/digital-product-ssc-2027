-- Refund confirmation email: a third outbox job type, keyed by the Razorpay refund id.
-- SQLite cannot alter a CHECK constraint, so fulfilment_jobs is rebuilt with the same columns plus refund_id.
-- Nothing references fulfilment_jobs (no foreign key, trigger or view), and every existing row is copied unchanged
-- (refund_id is NULL for them). Indexes are recreated exactly as in 0005.

CREATE TABLE fulfilment_jobs_new (
  id                  TEXT PRIMARY KEY,
  order_id            TEXT NOT NULL REFERENCES orders(id),
  job_type            TEXT NOT NULL CHECK (job_type IN ('order_confirmation', 'operator_resend', 'refund_confirmation')),
  -- 'order_confirmation:<order id>' | 'operator_resend:<order id>:<request>' | 'refund_confirmation:<razorpay refund id>'.
  -- Unique, so a duplicate webhook (or a second event for the same refund) can never create a second job or email.
  job_key             TEXT NOT NULL UNIQUE,
  -- Razorpay refund id (refunds.razorpay_refund_id). Set only for refund_confirmation jobs.
  refund_id           TEXT,
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'processing', 'sent', 'retry', 'failed', 'cancelled')),
  attempts            INTEGER NOT NULL DEFAULT 0,
  next_attempt_at     TEXT NOT NULL,
  locked_until        TEXT,
  lock_owner          TEXT,
  last_error_code     TEXT,
  provider_message_id TEXT,
  idempotency_epoch   INTEGER NOT NULL DEFAULT 0,
  attachment_mode     TEXT,
  sent_at             TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  CHECK (job_type <> 'refund_confirmation' OR refund_id IS NOT NULL)
);

INSERT INTO fulfilment_jobs_new
  (id, order_id, job_type, job_key, status, attempts, next_attempt_at, locked_until, lock_owner, last_error_code,
   provider_message_id, idempotency_epoch, attachment_mode, sent_at, created_at, updated_at)
SELECT id, order_id, job_type, job_key, status, attempts, next_attempt_at, locked_until, lock_owner, last_error_code,
       provider_message_id, idempotency_epoch, attachment_mode, sent_at, created_at, updated_at
FROM fulfilment_jobs;

DROP TABLE fulfilment_jobs;
ALTER TABLE fulfilment_jobs_new RENAME TO fulfilment_jobs;

CREATE UNIQUE INDEX idx_fulfilment_jobs_one_confirmation ON fulfilment_jobs (order_id) WHERE job_type = 'order_confirmation';
CREATE INDEX idx_fulfilment_jobs_due ON fulfilment_jobs (status, next_attempt_at);
CREATE INDEX idx_fulfilment_jobs_order ON fulfilment_jobs (order_id);
