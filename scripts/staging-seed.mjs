#!/usr/bin/env node
/**
 * STAGING-ONLY fixture seed. There is deliberately NO --target option: every remote step is hard-wired to `--env staging`.
 *
 *   node scripts/staging-seed.mjs                  write the three fixture files and print the SQL (no remote call)  [= --dry-run]
 *   node scripts/staging-seed.mjs --apply          also run the SQL against the STAGING D1 (needs the staging ids to be real)
 *
 * Safety:
 *  - The fixture product lives in packages/product-catalog/src/staging.ts. It is not in PRODUCTS, so scripts/seed-products.mjs
 *    (the production seed) can never emit it.
 *  - Before --apply, scripts/lib/staging.mjs must prove that the staging Worker, D1 and bucket are separate from production,
 *    that ENVIRONMENT=staging, RAZORPAY_MODE=test and the D1 id is not the placeholder.
 *  - Idempotent: every INSERT is ON CONFLICT DO NOTHING keyed on a fixed id or unique key, so a rerun changes nothing and a
 *    published release can never be altered by it.
 *  - The release is created as a DRAFT. Publishing is a separate, deliberate step (upload, then release-admin publish).
 *  - The files say "PHIXL STAGING TEST — NOT A CUSTOMER PRODUCT". They are not the SSC planner. No v1.1 candidate is touched.
 *
 * Whole staging fixture sequence (from the repository root):
 *   npm run staging:check
 *   node scripts/staging-seed.mjs --apply
 *   node scripts/upload-release-assets.mjs --product fixture-planner --release stg1 --dir workers/commerce-api/.wrangler/fixtures/staging --target staging
 *   node scripts/release-admin.mjs publish --product fixture-planner --release stg1 --target staging --confirm fixture-planner@stg1
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { STAGING_FIXTURE_PRODUCT as P, STAGING_FIXTURE_RELEASE, STAGING_MARKER, STAGING_STORAGE_FILES, stagingR2Key } from "../packages/product-catalog/src/staging.ts";
import { WORKER, parseFlags, run, stop, wrangler } from "./lib/common.mjs";
import { checkStagingConfig, loadStagingConfig } from "./lib/staging.mjs";

const USAGE = "Usage: node scripts/staging-seed.mjs [--apply] [--dry-run]";
const OUT_DIR = join(WORKER, ".wrangler", "fixtures", "staging");

/** A tiny structurally valid one-page PDF. ASCII only (the em dash is the WinAnsi escape \227), so xref offsets are exact. */
function pdf(width, height, line2) {
  const stream = `BT /F1 11 Tf 16 ${height - 40} Td (PHIXL STAGING TEST \\227 NOT A CUSTOMER PRODUCT) Tj 0 -18 Td (${line2}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${STAGING_MARKER}</title></head>
<body><h1>${STAGING_MARKER}</h1><p>This is a harmless staging test file (HTML companion). It is not a product and contains no planner content.</p></body></html>
`;

const FILES = {
  [STAGING_STORAGE_FILES.a4]: pdf(595, 842, "A4 PDF test file"),
  [STAGING_STORAGE_FILES.phone]: pdf(360, 640, "Phone PDF test file"),
  [STAGING_STORAGE_FILES.html]: Buffer.from(html, "utf8"),
};

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

function buildSql() {
  const releaseId = `rel_${P.slug}_${STAGING_FIXTURE_RELEASE}`;
  const config = JSON.stringify({ landing: P.landing, email: P.email, seo: P.seo });
  const out = [
    "PRAGMA foreign_keys = ON;",
    `INSERT INTO products (id, slug, domain, name, description, price_paise, currency, active, current_release, config_json)
VALUES (${q(P.id)}, ${q(P.slug)}, ${q(P.domain)}, ${q(P.name)}, ${q(P.description)}, ${P.pricePaise}, ${q(P.currency)}, 1, ${q(STAGING_FIXTURE_RELEASE)}, ${q(config)})
ON CONFLICT(id) DO NOTHING;`,
    `INSERT INTO product_releases (id, product_id, version, is_current)
VALUES (${q(releaseId)}, ${q(P.id)}, ${q(STAGING_FIXTURE_RELEASE)}, 1)
ON CONFLICT(product_id, version) DO NOTHING;`,
  ];
  for (const [i, a] of P.assets.entries()) {
    out.push(`INSERT INTO product_assets (id, product_id, release_id, slug, label, file_name, content_type, r2_key, sort_order)
VALUES (${q(`asset_${P.slug}_${STAGING_FIXTURE_RELEASE}_${a.slug}`)}, ${q(P.id)}, ${q(releaseId)}, ${q(a.slug)}, ${q(a.label)}, ${q(a.fileName)}, ${q(a.contentType)}, ${q(stagingR2Key(a.slug))}, ${i})
ON CONFLICT(release_id, slug) DO NOTHING;`);
  }
  return out.join("\n\n") + "\n";
}

async function main() {
  const { flags } = parseFlags(process.argv.slice(2), { apply: "boolean", "dry-run": "boolean" }, USAGE);
  if (flags.apply && flags["dry-run"]) stop(2, `Use either --apply or --dry-run.\n${USAGE}`);

  const cfg = loadStagingConfig();
  const problems = checkStagingConfig(cfg, { requireDeployed: Boolean(flags.apply) });
  if (problems.length) stop(1, `Staging configuration check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);

  mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, bytes] of Object.entries(FILES)) {
    writeFileSync(join(OUT_DIR, name), bytes);
    console.log(`  ${name.padEnd(24)} ${String(bytes.length).padStart(6)} bytes  sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
  }
  console.log(`Fixture files written to ${OUT_DIR}`);

  const sql = buildSql();
  if (!flags.apply) {
    console.log(`\nDRY RUN. SQL that --apply would run on ${cfg.d1.stagingName} (staging only):\n\n${sql}`);
    return;
  }

  const tmp = mkdtempSync(join(tmpdir(), "phixl-staging-seed-"));
  try {
    const file = join(tmp, "seed.sql");
    writeFileSync(file, sql, "utf8");
    const r = wrangler(["d1", "execute", "DB", "--remote", "--env", "staging", "--file", file]);
    if (r.status !== 0) stop(1, `wrangler d1 execute failed:\n${r.stderr.split("\n").slice(-8).join("\n")}`);
    console.log(`Seeded (idempotently) the fixture product ${P.slug}@${STAGING_FIXTURE_RELEASE} into ${cfg.d1.stagingName}. The release is still a DRAFT.`);
    console.log("Next: upload the files, then publish (see the header of this script).");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

run(main);
