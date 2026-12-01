-- Phase 2D: digital product fulfilment, secure downloads, email outbox.
-- Additive only: no table is rebuilt, no earlier migration is edited, no existing row is deleted.
-- The only existing-row write is the backfill of orders.product_release_id (a new, nullable column)
-- from the release the order already names in orders.release_version. No other order or payment column changes.

-- ---------------------------------------------------------------------------------------------------
-- Releases: a release can only be delivered to customers once it is published.
--   draft      : being prepared. Never sold, never delivered. Assets may still change.
--   published  : sold and delivered. Assets are immutable (see triggers).
--   superseded : no longer the current release but still delivered to the customers who bought it.
-- The 0001 seed created releases with released_at NULL, so every existing release starts as draft.
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE product_releases ADD COLUMN status TEXT NOT NULL DEFAULT 'draft'
  CHECK (status IN ('draft', 'published', 'superseded'));

-- Integrity metadata recorded by the owner-controlled upload script. sort_order drives display order and which
-- assets are dropped first when an email would exceed the provider's size limit (highest sort_order first).
ALTER TABLE product_assets ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE product_assets ADD COLUMN size_bytes INTEGER CHECK (size_bytes IS NULL OR size_bytes > 0);
ALTER TABLE product_assets ADD COLUMN sha256 TEXT CHECK (sha256 IS NULL OR length(sha256) = 64);
ALTER TABLE product_assets ADD COLUMN uploaded_at TEXT;

-- ---------------------------------------------------------------------------------------------------
-- Orders: pin each order to the exact release purchased, and hold a hashed order-status capability token.
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE orders ADD COLUMN product_release_id TEXT REFERENCES product_releases(id);
-- HMAC of the random status token the browser received when the order was created. The token itself is never stored.
ALTER TABLE orders ADD COLUMN status_token_hash TEXT;
ALTER TABLE orders ADD COLUMN status_token_expires_at TEXT;

-- Backfill only the new column, only where the (product, version) pair resolves to exactly one release.
UPDATE orders
SET product_release_id = (
  SELECT r.id FROM product_releases r WHERE r.product_id = orders.product_id AND r.version = orders.release_version
)
WHERE product_release_id IS NULL;

CREATE INDEX idx_orders_release ON orders (product_release_id);
CREATE UNIQUE INDEX idx_orders_status_token ON orders (status_token_hash) WHERE status_token_hash IS NOT NULL;

-- ---------------------------------------------------------------------------------------------------
-- Download tokens: bound to an order, a product and a release. Only a keyed hash is stored (token_hash).
-- At most one ACTIVE (not revoked) token per order, which is what makes token creation idempotent.
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE download_tokens ADD COLUMN release_id TEXT REFERENCES product_releases(id);
ALTER TABLE download_tokens ADD COLUMN revoked_reason TEXT;
ALTER TABLE download_tokens ADD COLUMN last_downloaded_at TEXT;
CREATE UNIQUE INDEX idx_download_tokens_one_active ON download_tokens (order_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------------------------------------
-- Durable outbox. One row per unit of fulfilment work. The row is inserted in the SAME D1 batch that marks the
-- order paid, so a paid order cannot exist without its job. A worker claims a row with a conditional UPDATE and a lease.
--   pending    : waiting for its first attempt
--   processing : claimed by a worker until locked_until (a crashed worker's lease simply expires)
--   retry      : a temporary error; will run again at next_attempt_at
--   sent       : download access exists and the email was accepted by the provider
--   failed     : permanent error or attempts exhausted. Operator action needed. The order stays paid.
--   cancelled  : the order was fully refunded before the work finished
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE fulfilment_jobs (
  id                  TEXT PRIMARY KEY,
  order_id            TEXT NOT NULL REFERENCES orders(id),
  job_type            TEXT NOT NULL CHECK (job_type IN ('order_confirmation', 'operator_resend')),
  -- 'order_confirmation:<order id>' for the automatic job. Unique, so a duplicate callback, webhook or
  -- reconciliation can never create a second fulfilment.
  job_key             TEXT NOT NULL UNIQUE,
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'processing', 'sent', 'retry', 'failed', 'cancelled')),
  attempts            INTEGER NOT NULL DEFAULT 0,
  next_attempt_at     TEXT NOT NULL,
  locked_until        TEXT,
  lock_owner          TEXT,
  last_error_code     TEXT,
  provider_message_id TEXT,
  -- Part of the provider idempotency key. Only an operator who accepts a possible duplicate email bumps it.
  idempotency_epoch   INTEGER NOT NULL DEFAULT 0,
  -- How the files reached the customer in the accepted email: all | partial | links_only.
  attachment_mode     TEXT,
  sent_at             TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
-- Exactly one automatic confirmation per order, whatever else is inserted.
CREATE UNIQUE INDEX idx_fulfilment_jobs_one_confirmation ON fulfilment_jobs (order_id) WHERE job_type = 'order_confirmation';
CREATE INDEX idx_fulfilment_jobs_due ON fulfilment_jobs (status, next_attempt_at);
CREATE INDEX idx_fulfilment_jobs_order ON fulfilment_jobs (order_id);

-- ---------------------------------------------------------------------------------------------------
-- Guard rails enforced by the database itself.
-- ---------------------------------------------------------------------------------------------------

-- A release moves forward only: draft -> published -> superseded.
CREATE TRIGGER trg_release_status_forward BEFORE UPDATE OF status ON product_releases
WHEN OLD.status <> NEW.status
 AND NOT ((OLD.status = 'draft' AND NEW.status = 'published') OR (OLD.status = 'published' AND NEW.status = 'superseded'))
BEGIN
  SELECT RAISE(ABORT, 'invalid release status transition');
END;

-- A release can be published only when it has assets and every active asset has been uploaded and checksummed.
CREATE TRIGGER trg_release_publish_requires_assets BEFORE UPDATE OF status ON product_releases
WHEN OLD.status = 'draft' AND NEW.status = 'published'
 AND (
   NOT EXISTS (SELECT 1 FROM product_assets a WHERE a.release_id = NEW.id AND a.active = 1)
   OR EXISTS (SELECT 1 FROM product_assets a WHERE a.release_id = NEW.id AND a.active = 1
              AND (a.sha256 IS NULL OR a.size_bytes IS NULL OR a.uploaded_at IS NULL))
 )
BEGIN
  SELECT RAISE(ABORT, 'release cannot be published: assets missing or not uploaded');
END;

-- Assets of a published release never change. This preserves the purchased asset manifest for every order.
CREATE TRIGGER trg_assets_immutable_after_publish BEFORE UPDATE ON product_assets
WHEN (SELECT status FROM product_releases WHERE id = OLD.release_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'assets of a published release are immutable');
END;
CREATE TRIGGER trg_assets_no_insert_after_publish BEFORE INSERT ON product_assets
WHEN (SELECT status FROM product_releases WHERE id = NEW.release_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'cannot add assets to a published release');
END;
CREATE TRIGGER trg_assets_no_delete_after_publish BEFORE DELETE ON product_assets
WHEN (SELECT status FROM product_releases WHERE id = OLD.release_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'cannot delete assets of a published release');
END;

-- Once an order is pinned to a release, the pin and the version never change.
CREATE TRIGGER trg_orders_release_pin BEFORE UPDATE OF product_release_id, release_version ON orders
WHEN OLD.product_release_id IS NOT NULL
 AND (NEW.product_release_id IS NOT OLD.product_release_id OR NEW.release_version IS NOT OLD.release_version)
BEGIN
  SELECT RAISE(ABORT, 'order release pin is immutable');
END;
