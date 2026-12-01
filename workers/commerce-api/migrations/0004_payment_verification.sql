-- Phase 2C: trusted payment verification, webhooks, refunds. Additive only: no table is rebuilt,
-- no existing row is changed, and no earlier migration is edited.

-- Gateway-reported total refunded for this payment, in paise. Recomputed from the refunds table
-- (never incremented), so a replayed refund event cannot double count.
ALTER TABLE payments ADD COLUMN amount_refunded_paise INTEGER NOT NULL DEFAULT 0;

-- Which trusted path confirmed the capture. signature_verified stays specific to the CHECKOUT
-- signature; a webhook-confirmed payment has signature_verified = 0 and confirmed_via = 'webhook'.
ALTER TABLE payments ADD COLUMN confirmed_via TEXT
  CHECK (confirmed_via IS NULL OR confirmed_via IN ('checkout_verify', 'webhook', 'reconciliation'));

-- One row per Razorpay refund. razorpay_refund_id is unique, so a replayed event inserts nothing.
-- payments.status values used in Phase 2C (the column is free text): callback_received, authorized,
-- captured, failed, partially_refunded, refunded.
CREATE TABLE refunds (
  id                   TEXT PRIMARY KEY,
  razorpay_refund_id   TEXT NOT NULL UNIQUE,
  razorpay_payment_id  TEXT NOT NULL REFERENCES payments(razorpay_payment_id),
  order_id             TEXT NOT NULL REFERENCES orders(id),
  amount_paise         INTEGER NOT NULL CHECK (amount_paise > 0),
  currency             TEXT NOT NULL,
  status               TEXT NOT NULL,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_refunds_payment ON refunds (razorpay_payment_id);
CREATE INDEX idx_refunds_order ON refunds (order_id);

-- Reconciliation scans pending payments.
CREATE INDEX idx_payments_status ON payments (status, updated_at);
