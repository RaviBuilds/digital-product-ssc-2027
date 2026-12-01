#!/usr/bin/env node
/**
 * OWNER-CONTROLLED release status and publication.
 *
 *   node scripts/release-admin.mjs status  --product <slug> --target local|staging|production
 *   node scripts/release-admin.mjs publish --product <slug> --release <version> --target local|staging|production --confirm <slug>@<version> [--dry-run]
 *
 * A release is delivered to customers only once it is PUBLISHED. publish:
 *   - requires the release to be a draft and every active asset to be uploaded and checksummed (the database also enforces this),
 *   - makes it the current release, so new orders reference it,
 *   - marks the previously published release 'superseded' (still delivered to the people who bought it),
 *   - from then on its assets are immutable (database triggers).
 * Nothing publishes automatically. The v1.1 SSC planner candidate is still PRE-PUBLICATION with outstanding human sign-offs: do not publish it
 * until those are complete.
 */
import { SLUG, VERSION, openD1, parseFlags, run, stop } from "./lib/common.mjs";

const USAGE = "Usage: release-admin.mjs status|publish --product <slug> [--release <version>] --target local|staging|production [--confirm <slug>@<version>] [--dry-run]";

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { product: "string", release: "string", target: "string", confirm: "string", "dry-run": "boolean" }, USAGE);
  const command = positional[0];
  const { product, release, target } = flags;
  if (!["status", "publish"].includes(command)) stop(2, USAGE);
  if (!product || !SLUG.test(product)) stop(2, `--product must be a product slug.\n${USAGE}`);
  if (!["local", "staging", "production"].includes(target)) stop(2, `--target must be local, staging or production.\n${USAGE}`);

  const d1 = openD1(target);
  try {
    const prod = d1.select("SELECT id, current_release FROM products WHERE slug = ?", product)[0];
    if (!prod) stop(1, `No product ${product} in ${d1.label}.`);
    const releases = d1.select(
      `SELECT r.id, r.version, r.status, r.is_current, r.released_at,
              (SELECT count(*) FROM product_assets a WHERE a.release_id = r.id AND a.active = 1) AS assets,
              (SELECT count(*) FROM product_assets a WHERE a.release_id = r.id AND a.active = 1 AND a.uploaded_at IS NOT NULL AND a.sha256 IS NOT NULL) AS uploaded
       FROM product_releases r WHERE r.product_id = ? ORDER BY r.created_at`,
      prod.id,
    );

    if (command === "status") {
      console.log(`${product} on ${d1.label}. products.current_release = ${prod.current_release}`);
      for (const r of releases) {
        console.log(`  ${r.version.padEnd(12)} ${r.status.padEnd(10)} current=${r.is_current}  assets uploaded ${r.uploaded}/${r.assets}${r.released_at ? `  released ${r.released_at}` : ""}`);
      }
      return;
    }

    if (!release || !VERSION.test(release)) stop(2, `--release is required for publish.\n${USAGE}`);
    if (flags.confirm !== `${product}@${release}`) stop(2, `Refusing: publishing needs --confirm ${product}@${release}.`);
    const rel = releases.find((r) => r.version === release);
    if (!rel) stop(1, `No release ${product}@${release} in ${d1.label}.`);
    if (rel.status !== "draft") stop(1, `Release is already ${rel.status}. Nothing to do.`);
    if (rel.assets === 0) stop(1, "The release has no active assets.");
    if (rel.uploaded !== rel.assets) stop(1, `Only ${rel.uploaded} of ${rel.assets} assets are uploaded and checksummed. Run upload-release-assets.mjs first.`);

    const now = new Date().toISOString();
    const stmts = [
      { sql: "UPDATE product_releases SET is_current = 0 WHERE product_id = ? AND is_current = 1 AND id <> ?", params: [prod.id, rel.id] },
      { sql: "UPDATE product_releases SET status = 'superseded' WHERE product_id = ? AND status = 'published' AND id <> ?", params: [prod.id, rel.id] },
      { sql: "UPDATE product_releases SET status = 'published', released_at = ?, is_current = 1 WHERE id = ? AND status = 'draft'", params: [now, rel.id] },
      { sql: "UPDATE products SET current_release = ?, updated_at = ? WHERE id = ?", params: [release, now, prod.id] },
    ];
    if (flags["dry-run"]) {
      console.log(`DRY RUN. Would publish ${product}@${release} on ${d1.label} and supersede the previous published release. Nothing changed.`);
      return;
    }
    const changes = d1.transaction(stmts);
    if (changes[2] !== 1) stop(1, "Publish did not take effect.");
    console.log(`Published ${product}@${release} on ${d1.label}. New orders now reference it. Superseded ${changes[1]} earlier release(s).`);
  } finally {
    d1.close();
  }
}

run(main);
