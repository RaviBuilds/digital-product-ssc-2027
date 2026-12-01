#!/usr/bin/env node
/**
 * Reconcile ONE existing Razorpay Test Mode payment into the LOCAL D1 database. Read-only unless --apply is given.
 *
 *   node scripts/reconcile-test-payment.mjs --order-reference PHX-R1HD35DZZSFDEBB70YYT            (dry run)
 *   node scripts/reconcile-test-payment.mjs --order-reference PHX-R1HD35DZZSFDEBB70YYT --apply    (local transition)
 *
 * Dry run (default): reads local D1, reads the stored browser callback, verifies the checkout signature, fetches the
 * Razorpay payment and order with authenticated GET requests, compares every field and prints a redacted report.
 * It opens the database read-only and makes no change.
 *
 * --apply: performs the same atomic payment -> captured / order -> paid transition the Worker uses (shared code in
 * workers/commerce-api/src/paymentCore.ts), after copying the database file. It refuses unless every check passes.
 *
 * Restrictions, enforced here:
 *  - Local D1 file under workers/commerce-api/.wrangler/state only. There is no remote option.
 *  - Razorpay Test Mode only: the key must start with rzp_test_. Live keys are refused before any request.
 *  - Only GET requests are made to Razorpay. No capture, refund or order creation exists in this script.
 *  - No download token, no email, no new payment. Nothing is printed that is a secret, a signature or a customer email.
 *
 * Needs Node 22.13+ (node:sqlite, TypeScript type stripping). No dependencies.
 */
import { copyFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  captureStatements,
  checkoutSignatureValid,
  evaluateGatewayCapture,
} from "../workers/commerce-api/src/paymentCore.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WORKER = join(ROOT, "workers", "commerce-api");
const D1_DIR = join(WORKER, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");
const API = "https://api.razorpay.com/v1";

const out = (s = "") => console.log(s);
/** Exits through the event loop, never process.exit(): exiting while a fetch socket is closing crashes Node on Windows. */
class Exit extends Error {
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}
function stop(code, message) {
  console.error(message);
  throw new Exit(code);
}

// ---------------------------------------------------------------- arguments
function parseArgs(argv) {
  const args = { orderReference: null, apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--order-reference") args.orderReference = argv[++i] ?? null;
    else if (a.startsWith("--order-reference=")) args.orderReference = a.slice("--order-reference=".length);
    else if (a === "--apply") args.apply = true;
    else stop(2, `Unknown argument "${a}". Usage: --order-reference <PHX-...> [--apply]`);
  }
  if (!args.orderReference || !/^PHX-[0-9A-Z]{20}$/.test(args.orderReference)) {
    stop(2, "Usage: node scripts/reconcile-test-payment.mjs --order-reference PHX-XXXXXXXXXXXXXXXXXXXX [--apply]");
  }
  return args;
}

// ---------------------------------------------------------------- credentials (never printed)
function readDevVars() {
  const file = join(WORKER, ".dev.vars");
  if (!existsSync(file)) stop(1, "workers/commerce-api/.dev.vars not found.");
  const vars = {};
  for (const line of readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*\uFEFF?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  const keyId = vars.RAZORPAY_KEY_ID;
  const keySecret = vars.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) stop(1, "RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are missing from .dev.vars.");
  if (!/^rzp_test_[A-Za-z0-9]+$/.test(keyId)) stop(1, "Refusing: the Razorpay key is not a Test Mode key (rzp_test_...). Live keys are never used.");
  return { keyId, keySecret };
}

// ---------------------------------------------------------------- local database
function findLocalDb() {
  if (!existsSync(D1_DIR)) stop(1, "Local D1 state not found. Run the Worker locally first (wrangler dev / d1 migrations apply --local).");
  const candidates = readdirSync(D1_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite").map((f) => join(D1_DIR, f));
  const withOrders = candidates.filter((f) => {
    const db = new DatabaseSync(f, { readOnly: true });
    try {
      return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='orders'").get());
    } finally {
      db.close();
    }
  });
  if (withOrders.length !== 1) stop(1, `Expected exactly one local D1 database with an orders table, found ${withOrders.length}.`);
  return withOrders[0];
}

// ---------------------------------------------------------------- gateway (GET only)
async function gatewayGet(path, creds) {
  if (!/^\/(payments\/pay_[A-Za-z0-9]+|orders\/order_[A-Za-z0-9]+)$/.test(path)) throw new Error("refusing to request an unexpected path");
  const res = await fetch(`${API}${path}`, {
    method: "GET",
    headers: { Authorization: "Basic " + Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString("base64"), Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const code = typeof body?.error?.code === "string" ? body.error.code : "-";
    throw new Error(`Razorpay GET ${path.split("/")[1]} failed: HTTP ${res.status} ${code}`);
  }
  return body;
}

const normPayment = (p) => ({
  id: String(p.id),
  order_id: p.order_id ?? null,
  amount: Number(p.amount),
  currency: String(p.currency),
  status: String(p.status),
  captured: p.captured === true,
  method: p.method ?? null,
  amount_refunded: Number(p.amount_refunded ?? 0),
  error_code: p.error_code || null,
  error_description: p.error_description || null,
  created_at: typeof p.created_at === "number" ? p.created_at : null,
});
const normOrder = (o) => ({
  id: String(o.id),
  amount: Number(o.amount),
  amount_paid: Number(o.amount_paid),
  amount_due: Number(o.amount_due),
  currency: String(o.currency),
  receipt: o.receipt ?? null,
  status: String(o.status),
});

// ---------------------------------------------------------------- main
async function main() {
const args = parseArgs(process.argv.slice(2));
const creds = readDevVars();
const dbPath = findLocalDb();
const nowIso = new Date().toISOString();

const db = new DatabaseSync(dbPath, { readOnly: true });
const order = db
  .prepare("SELECT id, order_reference, product_slug, amount_paise, currency, status, razorpay_order_id, paid_at FROM orders WHERE order_reference = ?")
  .get(args.orderReference);
if (!order) stop(1, "No local order has that reference.");
if (!order.razorpay_order_id) stop(1, "The local order has no stored Razorpay order id.");

const payments = db
  .prepare("SELECT id, order_id, razorpay_payment_id, razorpay_order_id, status, signature_verified, callback_signature, amount_paise, currency FROM payments WHERE order_id = ?")
  .all(order.id);
db.close();

out(`${args.apply ? "APPLY" : "DRY RUN (no changes will be made)"}  local D1: ${basename(dbPath).slice(0, 12)}...  Razorpay mode: test`);
out("");
out("Local order");
out(`  reference      ${order.order_reference}`);
out(`  product        ${order.product_slug}`);
out(`  amount         ${order.amount_paise} paise ${order.currency}`);
out(`  status         ${order.status}`);
out(`  razorpay order ${order.razorpay_order_id}`);
out(`  local payments ${payments.length}`);

const refusals = [];
const refuse = (why) => refusals.push(why);

if (payments.length !== 1) {
  refuse(`expected exactly one local payment for this order, found ${payments.length}`);
  report();
}
const local = payments[0];
out("Local payment");
out(`  payment id     ${local.razorpay_payment_id}`);
out(`  status         ${local.status}`);
out(`  signature_verified (stored flag) ${local.signature_verified}`);
out(`  callback signature stored        ${local.callback_signature ? "yes" : "no"}`);

if (local.razorpay_order_id !== order.razorpay_order_id) refuse("local payment row names a different Razorpay order than the local order");

// 1. Checkout signature over the STORED order id.
let signatureOk = false;
if (!local.callback_signature) refuse("no stored checkout signature to verify");
else {
  signatureOk = await checkoutSignatureValid(creds.keySecret, order.razorpay_order_id, local.razorpay_payment_id, local.callback_signature);
  if (!signatureOk) refuse("stored checkout signature is invalid");
}

// 2. Gateway reads.
let payment = null;
let gwOrder = null;
try {
  [payment, gwOrder] = (
    await Promise.all([gatewayGet(`/payments/${local.razorpay_payment_id}`, creds), gatewayGet(`/orders/${order.razorpay_order_id}`, creds)])
  ).map((x, i) => (i === 0 ? normPayment(x) : normOrder(x)));
} catch (e) {
  refuse(`could not read Razorpay: ${e.message}`);
}

let evaluation = null;
if (payment && gwOrder) {
  evaluation = evaluateGatewayCapture(order, local.razorpay_payment_id, payment, gwOrder, nowIso);
  const row = (name, a, b) => out(`  ${(ok(a, b) ? "PASS" : "FAIL")}  ${name.padEnd(26)} local=${String(a).padEnd(26)} gateway=${b}`);
  const ok = (a, b) => a === b;
  out("");
  out("Gateway payment");
  out(`  status ${payment.status}   captured ${payment.captured}   method ${payment.method ?? "-"}   refunded ${payment.amount_refunded}`);
  out("Gateway order");
  out(`  status ${gwOrder.status}   amount_paid ${gwOrder.amount_paid}   amount_due ${gwOrder.amount_due}   attempts n/a`);
  out("");
  out("Field comparison");
  row("payment id", local.razorpay_payment_id, payment.id);
  row("payment.order_id", order.razorpay_order_id, payment.order_id);
  row("order id", order.razorpay_order_id, gwOrder.id);
  row("receipt (exact)", order.order_reference, gwOrder.receipt);
  row("payment amount (paise)", order.amount_paise, payment.amount);
  row("order amount (paise)", order.amount_paise, gwOrder.amount);
  row("order amount_paid", order.amount_paise, gwOrder.amount_paid);
  row("order amount_due", 0, gwOrder.amount_due);
  row("payment currency", order.currency, payment.currency);
  row("order currency", order.currency, gwOrder.currency);
  row("payment status", "captured", payment.status);
  row("order status", "paid", gwOrder.status);
  out(`  receipt exact match: ${gwOrder.receipt === order.order_reference ? "yes" : "NO"}  (length local=${order.order_reference.length} gateway=${gwOrder.receipt?.length ?? "-"}; digit 0 vs letter O are compared character by character)`);
  if (!evaluation.ok) refuse(`gateway check failed: ${evaluation.code} (payment status ${evaluation.paymentStatus})`);
}

// 3. Local state must still be open for this payment. A payment id attached elsewhere is refused.
{
  const check = new DatabaseSync(dbPath, { readOnly: true });
  const elsewhere = check
    .prepare("SELECT order_id FROM payments WHERE razorpay_payment_id = ? AND order_id <> ?")
    .get(local.razorpay_payment_id, order.id);
  check.close();
  if (elsewhere) refuse("this payment id is already associated with a different local order");
}

const alreadyDone = order.status === "paid" && local.status === "captured";
if (!alreadyDone && !["created", "pending"].includes(order.status)) refuse(`local order status "${order.status}" cannot move to paid`);

report();

function report() {
  out("");
  if (refusals.length > 0) {
    out("RESULT: NOT RECONCILED. Refusing to apply:");
    for (const r of refusals) out(`  - ${r}`);
    out(args.apply ? "No change was made." : "Dry run only. No change was made.");
    throw new Exit(1);
  }
  if (alreadyDone) {
    out("RESULT: already reconciled. The local order is paid and the payment is captured. Nothing to do.");
    throw new Exit(0);
  }
  if (!args.apply) {
    out("RESULT: DRY RUN PASSED. Every check passed; the local transition WOULD be applied with --apply:");
    out("  payment -> captured (signature_verified = 1, captured_at from gateway, method from gateway)");
    out("  order   -> paid     (paid_at = server time now)");
    out("No change was made. The existing transaction is NOT yet reconciled.");
    throw new Exit(0);
  }

  // --apply: copy the database, then run the shared statements in one transaction.
  const backup = `${dbPath}.pre-reconcile-${nowIso.replace(/[:.]/g, "-")}.bak`;
  copyFileSync(dbPath, backup);
  for (const ext of ["-wal", "-shm"]) if (existsSync(dbPath + ext)) copyFileSync(dbPath + ext, backup + ext);

  const stmts = captureStatements({
    newPaymentRowId: "pay_unused_row_exists",
    orderId: order.id,
    razorpayOrderId: order.razorpay_order_id,
    razorpayPaymentId: local.razorpay_payment_id,
    amountPaise: order.amount_paise,
    currency: order.currency,
    method: evaluation.method,
    capturedAt: evaluation.capturedAt,
    checkoutSignatureVerified: signatureOk,
    via: "reconciliation",
    now: nowIso,
  });
  const rw = new DatabaseSync(dbPath);
  rw.exec("PRAGMA foreign_keys = ON;");
  try {
    rw.exec("BEGIN IMMEDIATE");
    for (const s of stmts) rw.prepare(s.sql).run(...s.params);
    rw.exec("COMMIT");
  } catch (e) {
    rw.exec("ROLLBACK");
    rw.close();
    stop(1, `RESULT: apply FAILED and was rolled back (${e.message}). A copy of the database is at ${basename(backup)}.`);
  }
  const o = rw.prepare("SELECT status, paid_at FROM orders WHERE id = ?").get(order.id);
  const p = rw.prepare("SELECT status, signature_verified, captured_at, method, confirmed_via FROM payments WHERE razorpay_payment_id = ?").get(local.razorpay_payment_id);
  const tokens = rw.prepare("SELECT count(*) AS c FROM download_tokens").get().c;
  const emails = rw.prepare("SELECT count(*) AS c FROM email_delivery_logs WHERE kind IN ('order_confirmation', 'reissue')").get().c;
  rw.close();

  out(`Database copied to ${basename(backup)} before changing anything.`);
  out(`order   status=${o.status} paid_at=${o.paid_at}`);
  out(`payment status=${p.status} signature_verified=${p.signature_verified} captured_at=${p.captured_at} method=${p.method} via=${p.confirmed_via}`);
  out(`download tokens=${tokens}  fulfilment emails=${emails}`);
  if (o.status === "paid" && p.status === "captured") {
    out("RESULT: RECONCILED locally. No download token or email was created.");
    throw new Exit(0);
  }
  stop(1, "RESULT: the transition did not take effect. The state above is what the database holds.");
}
}

main().catch((e) => {
  if (e instanceof Exit) process.exitCode = e.code;
  else {
    console.error(`Unexpected error: ${e?.message ?? e}`);
    process.exitCode = 1;
  }
});
