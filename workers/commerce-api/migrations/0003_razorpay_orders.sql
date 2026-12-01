-- Phase 2B: Razorpay order creation. Additive only: no table is rebuilt and no row is changed.
-- Existing columns already cover: order_reference, product_id, customer_email, amount_paise,
-- currency, status, razorpay_order_id (UNIQUE), created_at, updated_at.
-- No card number, CVV or UPI PIN is ever stored (none reaches this backend).

-- Retry key sent by the browser. One order per key.
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;
-- The email_verifications row that was consumed to create this order.
ALTER TABLE orders ADD COLUMN verification_id TEXT REFERENCES email_verifications(id);
-- Consent given at checkout, stamped by the server (not taken from the browser).
ALTER TABLE orders ADD COLUMN consent_accepted_at TEXT;
ALTER TABLE orders ADD COLUMN consent_policy_version TEXT;

-- One order per idempotency key, and one order per consumed verification.
-- This is what stops two payable local orders from a single verification token.
CREATE UNIQUE INDEX idx_orders_idempotency_key ON orders (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX idx_orders_verification ON orders (verification_id) WHERE verification_id IS NOT NULL;

-- Razorpay's callback signature as received. Not trusted: signature_verified stays 0 until Phase 2C.
ALTER TABLE payments ADD COLUMN callback_signature TEXT;
