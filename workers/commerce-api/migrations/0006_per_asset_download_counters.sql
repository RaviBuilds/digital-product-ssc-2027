-- Phase 2D.1: independent download allowance per asset.
-- Additive only. download_tokens.max_downloads now means "downloads allowed PER ASSET" (default 10 each), so a customer who
-- uses up the allowance on one file keeps the full allowance on the others. download_tokens.download_count is kept as a
-- derived total (maintained by the triggers below) so existing reports and operator tooling still read a sensible number.
-- The enforcement counter is download_asset_counts. Rows are created on first successful download of an asset.
-- Existing tokens: their per-asset counters start at 0, i.e. they get a fresh allowance per asset. No row is deleted.

CREATE TABLE download_asset_counts (
  token_id           TEXT NOT NULL REFERENCES download_tokens(id),
  asset_slug         TEXT NOT NULL,
  download_count     INTEGER NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  last_downloaded_at TEXT,
  PRIMARY KEY (token_id, asset_slug)
) WITHOUT ROWID;

-- Keep the token-level total in step with the per-asset counters.
CREATE TRIGGER trg_asset_counts_total_insert AFTER INSERT ON download_asset_counts
BEGIN
  UPDATE download_tokens SET download_count = download_count + NEW.download_count, last_downloaded_at = NEW.last_downloaded_at
  WHERE id = NEW.token_id;
END;

CREATE TRIGGER trg_asset_counts_total_update AFTER UPDATE OF download_count ON download_asset_counts
BEGIN
  UPDATE download_tokens SET download_count = download_count + (NEW.download_count - OLD.download_count), last_downloaded_at = NEW.last_downloaded_at
  WHERE id = NEW.token_id;
END;
