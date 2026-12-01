#!/usr/bin/env node
/**
 * OPERATOR commands for the fulfilment outbox. Local D1 only (the local wrangler state). There is no admin dashboard and no public endpoint.
 * It runs the SAME SQL as the Worker (workers/commerce-api/src/paymentCore.ts and fulfilmentCore.ts).
 *
 *   node scripts/fulfilment-admin.mjs list     [--status failed|retry|pending|processing|sent|cancelled]
 *   node scripts/fulfilment-admin.mjs show     --order-reference PHX-...
 *   node scripts/fulfilment-admin.mjs resend   --order-reference PHX-...   [--apply]   email the files again (same download link, a new email on purpose)
 *   node scripts/fulfilment-admin.mjs reissue  --order-reference PHX-...   [--apply]   revoke the current link, mint a new one, email it (lost link / allowance used up)
 *   node scripts/fulfilment-admin.mjs requeue  --order-reference PHX-...   [--apply] [--new-idempotency-key]   retry a FAILED job
 *   node scripts/fulfilment-admin.mjs enqueue  --order-reference PHX-...   [--apply]   create the job for a paid order that never got one
 *
 * Without --apply every write command is a dry run that explains what it would do. --apply first copies the database file.
 * resend/reissue/enqueue refuse an order that is not paid, is refunded, or whose release is a draft.
 * Nothing prints a customer email address or a download token. The Worker (scheduled run or `npm run fulfilment:process` against
 * `wrangler dev --test-scheduled`) performs the actual email send.
 */
import { copyFileSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { ENQUEUE_FULFILMENT_JOB } from "../workers/commerce-api/src/paymentCore.ts";
import { REQUEUE_FAILED_JOB, reissueStatements, resendStatements } from "../workers/commerce-api/src/fulfilmentCore.ts";
import { openD1, parseFlags, run, stop } from "./lib/common.mjs";

const USAGE = "Usage: fulfilment-admin.mjs list|show|resend|reissue|requeue|enqueue [--order-reference PHX-...] [--status <s>] [--apply] [--new-idempotency-key]";
const REF = /^PHX-[0-9A-Z]{20}$/;

async function main() {
  const { flags, positional } = parseFlags(
    process.argv.slice(2),
    { "order-reference": "string", status: "string", apply: "boolean", "new-idempotency-key": "boolean" },
    USAGE,
  );
  const command = positional[0];
  if (!["list", "show", "resend", "reissue", "requeue", "enqueue"].includes(command)) stop(2, USAGE);

  const d1 = openD1("local");
  try {
    if (command === "list") {
      const rows = d1.select(
        `SELECT j.status, j.job_type, j.attempts, j.next_attempt_at, j.last_error_code, o.order_reference
         FROM fulfilment_jobs j JOIN orders o ON o.id = j.order_id ${flags.status ? "WHERE j.status = ?" : ""} ORDER BY j.created_at DESC LIMIT 50`,
        ...(flags.status ? [flags.status] : []),
      );
      console.log(`${rows.length} job(s) in ${d1.label}`);
      for (const r of rows) console.log(`  ${r.order_reference}  ${r.job_type.padEnd(18)} ${r.status.padEnd(10)} attempts=${r.attempts} next=${r.next_attempt_at} error=${r.last_error_code ?? "-"}`);
      return;
    }

    const ref = flags["order-reference"];
    if (!ref || !REF.test(ref)) stop(2, `--order-reference PHX-XXXXXXXXXXXXXXXXXXXX is required.\n${USAGE}`);
    const order = d1.select(
      `SELECT o.id, o.status, o.product_slug, o.release_version, r.status AS release_status,
              (SELECT p.status FROM payments p WHERE p.order_id = o.id ORDER BY p.updated_at DESC LIMIT 1) AS payment_status
       FROM orders o LEFT JOIN product_releases r ON r.id = o.product_release_id WHERE o.order_reference = ?`,
      ref,
    )[0];
    if (!order) stop(1, "No local order has that reference.");
    const jobs = d1.select("SELECT id, job_type, status, attempts, last_error_code, attachment_mode, sent_at FROM fulfilment_jobs WHERE order_id = ? ORDER BY created_at", order.id);
    const tokens = d1.select("SELECT revoked_at, revoked_reason, expires_at, download_count, max_downloads FROM download_tokens WHERE order_id = ? ORDER BY created_at", order.id);

    console.log(`Order ${ref}: ${order.product_slug}@${order.release_version}  order=${order.status}  payment=${order.payment_status ?? "-"}  release=${order.release_status ?? "UNPINNED"}`);
    for (const j of jobs) console.log(`  job ${j.job_type} ${j.status} attempts=${j.attempts} error=${j.last_error_code ?? "-"} mode=${j.attachment_mode ?? "-"}`);
    for (const t of tokens) console.log(`  token ${t.revoked_at ? `revoked(${t.revoked_reason})` : "active"} downloads ${t.download_count}/${t.max_downloads} expires ${t.expires_at}`);
    if (command === "show") return;

    const deliverable = order.status === "paid" && ["published", "superseded"].includes(order.release_status ?? "");
    const now = new Date().toISOString();
    let stmts;
    let what;
    if (command === "enqueue") {
      if (!deliverable) stop(1, `Refusing: the order must be paid and pinned to a published release (order=${order.status}, release=${order.release_status ?? "none"}).`);
      if (jobs.some((j) => j.job_type === "order_confirmation")) stop(1, "This order already has its confirmation job. Use requeue if it failed.");
      stmts = [{ sql: ENQUEUE_FULFILMENT_JOB, params: [order.id, now] }];
      what = "create the one automatic fulfilment job";
    } else if (command === "requeue") {
      const failed = jobs.filter((j) => j.status === "failed");
      if (failed.length !== 1) stop(1, `Expected exactly one failed job for this order, found ${failed.length}.`);
      stmts = [{ sql: REQUEUE_FAILED_JOB, params: [failed[0].id, now, flags["new-idempotency-key"] ? 1 : 0] }];
      what = flags["new-idempotency-key"]
        ? "retry the failed job with a NEW email idempotency key (a duplicate email is possible if the earlier attempt was actually delivered)"
        : "retry the failed job with the SAME email idempotency key (no duplicate inside the provider's 24 hour window)";
    } else {
      if (!deliverable) stop(1, `Refusing: the order must be paid and pinned to a published release (order=${order.status}, release=${order.release_status ?? "none"}).`);
      const id = randomUUID();
      stmts = command === "reissue" ? reissueStatements(order.id, now, id) : resendStatements(order.id, now, id);
      what = command === "reissue" ? "revoke the current download link and email a NEW link and files" : "email the files again with the same download link";
    }

    console.log(`\nWould: ${what}.`);
    if (!flags.apply) {
      console.log("Dry run. Add --apply to do it. Nothing was changed.");
      return;
    }
    const backup = `${d1.path}.pre-fulfilment-admin-${now.replace(/[:.]/g, "-")}.bak`;
    copyFileSync(d1.path, backup);
    for (const ext of ["-wal", "-shm"]) if (existsSync(d1.path + ext)) copyFileSync(d1.path + ext, backup + ext);
    const changes = d1.transaction(stmts);
    console.log(`Database copied to ${basename(backup)} first. Rows changed per statement: ${changes.join(", ")}.`);
    if (command !== "requeue" && changes.at(-1) === 0) stop(1, "Nothing was queued (the same request already exists, or the order is not eligible).");
    console.log("Queued. The Worker sends the email on its next outbox run (scheduled trigger, or: npm run fulfilment:process against `wrangler dev --test-scheduled`).");
  } finally {
    d1.close();
  }
}

run(main);
