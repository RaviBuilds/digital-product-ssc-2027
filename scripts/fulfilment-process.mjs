#!/usr/bin/env node
/**
 * Runs one fulfilment outbox pass on your LOCAL dev Worker, for development only.
 *
 *   1) In workers/commerce-api:   npm run dev:scheduled        (wrangler dev --test-scheduled, with FULFILMENT_EMAIL_MODE=dryrun in .dev.vars for no real email)
 *   2) In the project root:       npm run fulfilment:process
 *
 * It calls wrangler's local-only /cdn-cgi/handler/scheduled test route (Wrangler 4; older versions used /__scheduled), which triggers the Worker's scheduled handler (payment reconciliation, then
 * the outbox). It refuses any address that is not localhost, so it can never be pointed at a deployed Worker. The Worker does the work and
 * logs only counts. This script prints nothing from the database. Inspect results with: npm run fulfilment -- list
 */
import { run, stop } from "./lib/common.mjs";

async function main() {
  const base = process.argv[2] ?? "http://127.0.0.1:8787";
  let url;
  try {
    url = new URL(base);
  } catch {
    stop(2, "Usage: node scripts/fulfilment-process.mjs [http://127.0.0.1:8787]");
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.protocol !== "http:") {
    stop(2, "Refusing: this command only talks to a local `wrangler dev` Worker (http://127.0.0.1:<port>).");
  }
  const res = await fetch(new URL("/cdn-cgi/handler/scheduled?cron=*+*+*+*+*", url), { signal: AbortSignal.timeout(60_000) }).catch((e) => {
    stop(1, `Could not reach ${url.origin}. Start it with: npm run dev:scheduled (in workers/commerce-api). (${e?.cause?.code ?? e?.message})`);
  });
  const text = (await res.text()).slice(0, 200);
  if (!res.ok) stop(1, `Worker answered HTTP ${res.status}. Is it started with --test-scheduled?`);
  console.log(`Outbox pass requested (HTTP ${res.status}${text ? `, ${text.trim()}` : ""}). See the wrangler dev terminal for the [fulfilment] counts.`);
}

run(main);
