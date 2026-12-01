#!/usr/bin/env node
/**
 * LOCAL-ONLY test fixtures for the fulfilment flow. Harmless files, a separate fixture product, no real customer data.
 *
 *   node scripts/fixtures-local.mjs                 create the fixture product, a DRAFT release with three assets, and fixture files on disk
 *   node scripts/fixtures-local.mjs --order         also create a PAID fixture order (needs the fixture release to be published first)
 *   node scripts/fixtures-local.mjs --order --print-status-token     print the order status token (a local test secret) for curl
 *
 * It only inserts rows for the fixture product (slug fixture-planner, release fx1). It never changes, deletes or reads another product's
 * rows, never touches ssc-2027, and refuses anything but the local database. The files it writes are NOT the SSC planner: they are tiny
 * placeholders whose text says so.
 *
 * Typical local demonstration, from the project root (see docs/PHASE_2D_FULFILMENT_REPORT.md for the full run):
 *   node scripts/fixtures-local.mjs
 *   node scripts/upload-release-assets.mjs --product fixture-planner --release fx1 --dir workers/commerce-api/.wrangler/fixtures/fixture-planner/fx1 --target local
 *   node scripts/release-admin.mjs publish --product fixture-planner --release fx1 --target local --confirm fixture-planner@fx1
 *   node scripts/fixtures-local.mjs --order --print-status-token
 */
import { createHmac, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { captureStatements } from "../workers/commerce-api/src/paymentCore.ts";
import { WORKER, openD1, parseFlags, readDevVars, run, stop } from "./lib/common.mjs";

const USAGE = "Usage: node scripts/fixtures-local.mjs [--order] [--print-status-token] [--email <address>]";
const PRODUCT = { id: "prod_fixture_planner", slug: "fixture-planner", domain: "fixture.phixl.online", release: "fx1", releaseId: "rel_fixture-planner_fx1" };
const ASSETS = [
  { slug: "doc-a", label: "Fixture PDF A", file: "fixture-a.pdf", type: "application/pdf" },
  { slug: "doc-b", label: "Fixture PDF B", file: "fixture-b.pdf", type: "application/pdf" },
  { slug: "web", label: "Fixture HTML companion", file: "fixture-companion.html", type: "text/html" },
];
const outDir = join(WORKER, ".wrangler", "fixtures", PRODUCT.slug, PRODUCT.release);

/** A tiny but structurally valid PDF with one page of text. Not a real document. */
function fixturePdf(title) {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    null,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const stream = `BT /F1 12 Tf 20 80 Td (PHIXL TEST FIXTURE - ${title}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let body = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return body;
}

const fixtureHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>PHIXL test fixture</title></head>
<body><h1>PHIXL TEST FIXTURE</h1><p>This is a harmless local test file. It is not a product.</p></body></html>
`;

async function main() {
  const { flags } = parseFlags(process.argv.slice(2), { order: "boolean", "print-status-token": "boolean", email: "string" }, USAGE);

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "fixture-a.pdf"), fixturePdf("A"));
  writeFileSync(join(outDir, "fixture-b.pdf"), fixturePdf("B"));
  writeFileSync(join(outDir, "fixture-companion.html"), fixtureHtml);
  console.log(`Fixture files written to ${outDir}`);

  const d1 = openD1("local");
  try {
    const exists = d1.select("SELECT id FROM products WHERE slug = ?", PRODUCT.slug)[0];
    if (!exists) {
      const config = JSON.stringify({
        email: { fromAddress: "orders@mail.phixl.online", replyTo: "write2ravi14@gmail.com", supportEmail: "write2ravi14@gmail.com", subjectPrefix: "Fixture Planner" },
      });
      d1.transaction([
        {
          sql: `INSERT INTO products (id, slug, domain, name, description, price_paise, currency, active, current_release, config_json)
                VALUES (?, ?, ?, 'PHIXL Fixture Planner (local test)', 'Local fixture product. Not for sale.', 9900, 'INR', 1, ?, ?)`,
          params: [PRODUCT.id, PRODUCT.slug, PRODUCT.domain, PRODUCT.release, config],
        },
        { sql: "INSERT INTO product_releases (id, product_id, version, is_current) VALUES (?, ?, ?, 1)", params: [PRODUCT.releaseId, PRODUCT.id, PRODUCT.release] },
        ...ASSETS.map((a, i) => ({
          sql: `INSERT INTO product_assets (id, product_id, release_id, slug, label, file_name, content_type, r2_key, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [`asset_${PRODUCT.slug}_${PRODUCT.release}_${a.slug}`, PRODUCT.id, PRODUCT.releaseId, a.slug, a.label, a.file, a.type, `products/${PRODUCT.slug}/${PRODUCT.release}/${a.file}`, i],
        })),
      ]);
      console.log("Created the fixture product, a DRAFT release and 3 assets in the local D1.");
    } else console.log("Fixture product already exists. Left unchanged.");

    if (!flags.order) {
      console.log("\nNext: upload the fixtures, then publish the fixture release (commands in the header of this script).");
      return;
    }

    const rel = d1.select("SELECT status FROM product_releases WHERE id = ?", PRODUCT.releaseId)[0];
    if (rel?.status !== "published") stop(1, `The fixture release is ${rel?.status ?? "missing"}. Upload the fixtures and publish it first (see the header of this script).`);

    const suffix = randomBytes(5).toString("hex");
    const orderId = `ord_fixture_${suffix}`;
    const reference = `PHX-${randomBytes(20).reduce((s, b) => s + "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[b % 32], "")}`;
    const rz = `order_fixture${suffix}`;
    const pay = `pay_fixture${suffix}`;
    const now = new Date().toISOString();
    const secret = readDevVars().OTP_HASH_SECRET;
    // Same derivation as workers/commerce-api/src/orders.ts (deriveStatusToken / statusTokenHash).
    const statusToken = secret ? createHmac("sha256", secret).update(`order-status-token:v1:${orderId}`).digest("hex") : null;
    const statusHash = statusToken ? createHmac("sha256", secret).update(`order-status-hash:v1:${statusToken}`).digest("hex") : null;
    const email = flags.email ?? "fixture-buyer@example.invalid";

    const changes = d1.transaction([
      {
        sql: `INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency, status,
                                  razorpay_order_id, idempotency_key, created_at, updated_at, product_release_id, status_token_hash, status_token_expires_at)
              VALUES (?, ?, ?, ?, ?, ?, 9900, 'INR', 'pending', ?, ?, ?, ?, ?, ?, ?)`,
        params: [orderId, reference, PRODUCT.id, PRODUCT.slug, PRODUCT.release, email, rz, `fixture_${suffix}_0123456789`, now, now, PRODUCT.releaseId, statusHash, new Date(Date.now() + 24 * 3600_000).toISOString()],
      },
      {
        sql: `INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency, signature_verified, created_at, updated_at)
              VALUES (?, ?, ?, ?, 'callback_received', 9900, 'INR', 0, ?, ?)`,
        params: [`pay_row_${suffix}`, orderId, pay, rz, now, now],
      },
      // The very same statements the Worker runs when a payment is confirmed: capture, order paid, ONE job, in one transaction.
      ...captureStatements({
        newPaymentRowId: `pay_row_${suffix}`, orderId, razorpayOrderId: rz, razorpayPaymentId: pay, amountPaise: 9900, currency: "INR",
        method: "fixture", capturedAt: now, checkoutSignatureVerified: false, via: "webhook", now,
      }),
    ]);
    const job = d1.select("SELECT status FROM fulfilment_jobs WHERE order_id = ?", orderId)[0];
    console.log(`\nCreated paid FIXTURE order ${reference} (not a real payment). Job: ${job?.status ?? "none"} (statements changed ${changes.join(",")}).`);
    if (flags["print-status-token"]) {
      console.log(statusToken ? `Status token (local test secret): ${statusToken}` : "OTP_HASH_SECRET is missing from .dev.vars, so no status token can be derived.");
    }
  } finally {
    d1.close();
  }
}

run(main);
