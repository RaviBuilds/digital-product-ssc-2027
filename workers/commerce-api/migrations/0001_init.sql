-- PHIXL commerce: initial schema (D1 / SQLite).
-- Money is stored as integer paise. Timestamps are ISO-8601 UTC text.
-- Order and payment history is preserved: no ON DELETE CASCADE from orders/payments.
-- No card data or payment credentials are stored; only Razorpay identifiers and status.

PRAGMA foreign_keys = ON;

CREATE TABLE products (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  domain          TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  description     TEXT NOT NULL,
  price_paise     INTEGER NOT NULL CHECK (price_paise > 0),
  currency        TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  current_release TEXT NOT NULL,
  config_json     TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE product_releases (
  id            TEXT PRIMARY KEY,
  product_id    TEXT NOT NULL REFERENCES products(id),
  version       TEXT NOT NULL,
  notes         TEXT,
  released_at   TEXT,
  is_current    INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (product_id, version)
);
-- At most one current release per product.
CREATE UNIQUE INDEX idx_product_releases_current
  ON product_releases (product_id) WHERE is_current = 1;

CREATE TABLE product_assets (
  id            TEXT PRIMARY KEY,
  product_id    TEXT NOT NULL REFERENCES products(id),
  release_id    TEXT NOT NULL REFERENCES product_releases(id),
  slug          TEXT NOT NULL,
  label         TEXT NOT NULL,
  file_name     TEXT NOT NULL,
  content_type  TEXT NOT NULL,
  r2_key        TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (release_id, slug),
  UNIQUE (r2_key)
);
CREATE INDEX idx_product_assets_product ON product_assets (product_id);

CREATE TABLE orders (
  id                  TEXT PRIMARY KEY,
  order_reference     TEXT NOT NULL UNIQUE,
  product_id          TEXT NOT NULL REFERENCES products(id),
  product_slug        TEXT NOT NULL,
  release_version     TEXT NOT NULL,
  customer_email      TEXT NOT NULL,
  amount_paise        INTEGER NOT NULL CHECK (amount_paise > 0),
  currency            TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'created'
                      CHECK (status IN ('created', 'pending', 'paid', 'failed', 'refunded')),
  razorpay_order_id   TEXT UNIQUE,
  source_origin       TEXT,
  paid_at             TEXT,
  refunded_at         TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_orders_product ON orders (product_id, created_at);
CREATE INDEX idx_orders_email ON orders (customer_email);
CREATE INDEX idx_orders_status ON orders (status);

CREATE TABLE payments (
  id                    TEXT PRIMARY KEY,
  order_id              TEXT NOT NULL REFERENCES orders(id),
  razorpay_payment_id   TEXT NOT NULL UNIQUE,
  razorpay_order_id     TEXT NOT NULL,
  status                TEXT NOT NULL,
  method                TEXT,
  amount_paise          INTEGER NOT NULL,
  currency              TEXT NOT NULL,
  signature_verified    INTEGER NOT NULL DEFAULT 0 CHECK (signature_verified IN (0, 1)),
  error_code            TEXT,
  error_description     TEXT,
  captured_at           TEXT,
  refunded_at           TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_payments_order ON payments (order_id);

CREATE TABLE email_verifications (
  id              TEXT PRIMARY KEY,
  product_id      TEXT NOT NULL REFERENCES products(id),
  email           TEXT NOT NULL,
  otp_hash        TEXT NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  max_attempts    INTEGER NOT NULL DEFAULT 5,
  expires_at      TEXT NOT NULL,
  verified_at     TEXT,
  consumed_at     TEXT,
  request_ip_hash TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_email_verifications_lookup ON email_verifications (email, product_id, created_at);
CREATE INDEX idx_email_verifications_ip ON email_verifications (request_ip_hash, created_at);

CREATE TABLE download_tokens (
  id               TEXT PRIMARY KEY,
  order_id         TEXT NOT NULL REFERENCES orders(id),
  product_id       TEXT NOT NULL REFERENCES products(id),
  token_hash       TEXT NOT NULL UNIQUE,
  expires_at       TEXT NOT NULL,
  max_downloads    INTEGER NOT NULL DEFAULT 10,
  download_count   INTEGER NOT NULL DEFAULT 0,
  revoked_at       TEXT,
  reissued_from_id TEXT REFERENCES download_tokens(id),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_download_tokens_order ON download_tokens (order_id);

CREATE TABLE webhook_events (
  id                 TEXT PRIMARY KEY,
  provider           TEXT NOT NULL DEFAULT 'razorpay',
  provider_event_id  TEXT NOT NULL,
  event_type         TEXT NOT NULL,
  payload_hash       TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'received'
                     CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  error              TEXT,
  received_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  processed_at       TEXT,
  -- Idempotency: one row per provider event, so repeats never re-fulfil.
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE email_delivery_logs (
  id                 TEXT PRIMARY KEY,
  order_id           TEXT REFERENCES orders(id),
  product_id         TEXT REFERENCES products(id),
  kind               TEXT NOT NULL CHECK (kind IN ('otp', 'order_confirmation', 'reissue')),
  to_email           TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'sent', 'failed', 'dead')),
  attempts           INTEGER NOT NULL DEFAULT 0,
  next_attempt_at    TEXT,
  provider_message_id TEXT,
  provider_response  TEXT,
  last_error         TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- One confirmation email per paid order, even if fulfilment runs twice.
CREATE UNIQUE INDEX idx_email_logs_one_confirmation
  ON email_delivery_logs (order_id) WHERE kind = 'order_confirmation';
CREATE INDEX idx_email_logs_retry ON email_delivery_logs (status, next_attempt_at);
