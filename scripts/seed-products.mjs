#!/usr/bin/env node
/**
 * Generates D1 seed SQL from the central catalogue.
 *   node --experimental-strip-types scripts/seed-products.mjs workers/commerce-api/.wrangler/seed.sql
 *   npx wrangler d1 execute phixl-commerce --local --file=.wrangler/seed.sql   (from workers/commerce-api)
 * Upserts only touch a row when a value differs, so reruns create no duplicates and change nothing.
 * Releases are seeded as drafts (the status column defaults to draft; this script never publishes and never changes a status).
 * Older releases of the same product are set to is_current = 0 before the current one is upserted. NOTE: until the new release is published
 * (scripts/release-admin.mjs publish), new orders find no current published release, so run seed and publish back to back.
 * Asset order in the catalogue becomes sort_order (display order, and the order assets are dropped from an email when it is too large).
 * Assets of a PUBLISHED release are immutable in the database, so re-seeding cannot alter what a customer bought.
 */
import { writeFileSync } from "node:fs";
import { PRODUCTS, validateCatalog } from "../packages/product-catalog/src/index.ts";
import { getAssetR2Key } from "../packages/product-catalog/src/storage.ts";

validateCatalog();
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const out = ["PRAGMA foreign_keys = ON;"];

for (const p of PRODUCTS) {
  const releaseId = `rel_${p.slug}_${p.currentRelease}`;
  const config = JSON.stringify({ landing: p.landing, email: p.email, seo: p.seo });
  out.push(
    `INSERT INTO products (id, slug, domain, name, description, price_paise, currency, active, current_release, config_json)
VALUES (${q(p.id)}, ${q(p.slug)}, ${q(p.domain)}, ${q(p.name)}, ${q(p.description)}, ${p.pricePaise}, ${q(p.currency)}, ${p.active ? 1 : 0}, ${q(p.currentRelease)}, ${q(config)})
ON CONFLICT(id) DO UPDATE SET slug=excluded.slug, domain=excluded.domain, name=excluded.name, description=excluded.description,
  price_paise=excluded.price_paise, active=excluded.active, current_release=excluded.current_release, config_json=excluded.config_json,
  updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')\nWHERE products.slug IS NOT excluded.slug OR products.domain IS NOT excluded.domain OR products.name IS NOT excluded.name\n  OR products.description IS NOT excluded.description OR products.price_paise IS NOT excluded.price_paise\n  OR products.active IS NOT excluded.active OR products.current_release IS NOT excluded.current_release\n  OR products.config_json IS NOT excluded.config_json;`,
    // idx_product_releases_current allows ONE is_current=1 row per product, so older releases are demoted first, in the same
    // SQL file. Rows are only demoted, never deleted or re-statused: orders stay pinned to the release they bought.
    `UPDATE product_releases SET is_current = 0 WHERE product_id = ${q(p.id)} AND version <> ${q(p.currentRelease)} AND is_current = 1;`,
    `INSERT INTO product_releases (id, product_id, version, is_current)
VALUES (${q(releaseId)}, ${q(p.id)}, ${q(p.currentRelease)}, 1)
ON CONFLICT(product_id, version) DO UPDATE SET is_current=1 WHERE product_releases.is_current IS NOT 1;`,
  );
  for (const [sortOrder, a] of p.assets.entries()) {
    out.push(
      `INSERT INTO product_assets (id, product_id, release_id, slug, label, file_name, content_type, r2_key, sort_order)
VALUES (${q(`asset_${p.slug}_${p.currentRelease}_${a.slug}`)}, ${q(p.id)}, ${q(releaseId)}, ${q(a.slug)}, ${q(a.label)}, ${q(a.fileName)}, ${q(a.contentType)}, ${q(getAssetR2Key(p, a))}, ${sortOrder})
ON CONFLICT(release_id, slug) DO UPDATE SET label=excluded.label, file_name=excluded.file_name, content_type=excluded.content_type, r2_key=excluded.r2_key, sort_order=excluded.sort_order\nWHERE product_assets.label IS NOT excluded.label OR product_assets.file_name IS NOT excluded.file_name\n  OR product_assets.content_type IS NOT excluded.content_type OR product_assets.r2_key IS NOT excluded.r2_key\n  OR product_assets.sort_order IS NOT excluded.sort_order;`,
    );
  }
}
const sql = out.join("\n\n") + "\n";
const target = process.argv[2];
if (target) writeFileSync(target, sql, "utf8");
else console.log(sql);
