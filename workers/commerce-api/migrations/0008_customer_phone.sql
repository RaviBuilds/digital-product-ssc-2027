-- Frictionless checkout: the buyer gives a mobile number (required) and an email (optional); there is no pre-payment email OTP.
-- Additive only. No table is rebuilt and no row is touched, so every existing paid order keeps working unchanged.
--   * customer_phone: normalised "+91XXXXXXXXXX". NULL for orders created before this migration.
--   * customer_email stays NOT NULL (SQLite cannot relax it without rebuilding the live orders table). An order placed without an
--     email stores the empty string, and the application treats '' and NULL identically as "no email provided".
-- Wrangler applies each migration file once, so this ALTER is not re-run on production.

ALTER TABLE orders ADD COLUMN customer_phone TEXT;
