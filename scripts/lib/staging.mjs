/**
 * Staging safety checks shared by the staging scripts. Pure reading of workers/commerce-api/wrangler.toml. Nothing here
 * contacts Cloudflare, and nothing prints a secret.
 *
 * What it proves before any staging script touches a remote resource:
 *   - the staging environment has its OWN Worker name, D1 database name and id, and private bucket,
 *   - none of them equals the production value (name, id or bucket),
 *   - the staging D1 id is a real id (not the all-zero placeholder),
 *   - ENVIRONMENT is "staging" and RAZORPAY_MODE is "test",
 *   - no cron trigger is active on staging or production unless it is deliberately enabled.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { WORKER } from "./common.mjs";

const ZERO_ID = "00000000-0000-0000-0000-000000000000";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tiny TOML reader: sections ([a.b] and [[a.b]]) with `key = "string"` or `key = [..]` lines. Enough for wrangler.toml. */
export function parseWranglerToml(text) {
  const sections = [];
  let current = { name: "", items: {} };
  sections.push(current);
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s+|\s+$/g, "");
    if (!line || line.startsWith("#")) continue;
    const head = line.match(/^\[\[?([^\]]+)\]\]?$/);
    if (head) {
      current = { name: head[1].trim(), items: {} };
      sections.push(current);
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.*)$/);
    if (!kv) continue;
    const value = kv[2].replace(/\s+#.*$/, "").trim();
    current.items[kv[1]] = value.startsWith('"') ? value.replace(/^"(.*)"$/, "$1") : value;
  }
  return sections;
}

const first = (sections, name) => sections.find((s) => s.name === name)?.items ?? null;

export function loadStagingConfig() {
  const text = readFileSync(join(WORKER, "wrangler.toml"), "utf8");
  const s = parseWranglerToml(text);
  const top = s[0].items;
  const prodDb = first(s, "env.production.d1_databases") ?? first(s, "d1_databases") ?? {};
  const prodR2 = first(s, "env.production.r2_buckets") ?? first(s, "r2_buckets") ?? {};
  const stg = first(s, "env.staging") ?? {};
  const stgVars = first(s, "env.staging.vars") ?? {};
  const stgDb = first(s, "env.staging.d1_databases") ?? {};
  const stgR2 = first(s, "env.staging.r2_buckets") ?? {};
  return {
    worker: { production: first(s, "env.production")?.name ?? top.name, staging: stg.name },
    d1: { productionName: prodDb.database_name, productionId: prodDb.database_id, stagingName: stgDb.database_name, stagingId: stgDb.database_id },
    r2: { production: prodR2.bucket_name, staging: stgR2.bucket_name },
    vars: stgVars,
    prodVars: first(s, "env.production.vars"),
    // An active trigger needs an uncommented section header at the start of a line. Commented examples do not count.
    activeCronOnStaging: /^\[env\.staging\.triggers\]/m.test(text),
    activeCronOnProduction: /^\[triggers\]/m.test(text) || /^\[env\.production\.triggers\]/m.test(text),
  };
}

/** Returns a list of problems. Empty = the staging configuration is isolated and complete. `requireDeployed` also demands real ids/origins. */
export function checkStagingConfig(cfg, { requireDeployed = true } = {}) {
  const problems = [];
  const bad = (m) => problems.push(m);
  if (!cfg.worker.staging) bad("env.staging has no Worker name.");
  if (cfg.worker.staging && cfg.worker.staging === cfg.worker.production) bad("The staging Worker name equals the production Worker name.");
  if (!cfg.d1.stagingName?.endsWith("-staging")) bad(`The staging D1 database name must end with -staging (found ${cfg.d1.stagingName ?? "none"}).`);
  if (cfg.d1.stagingName && cfg.d1.stagingName === cfg.d1.productionName) bad("The staging D1 database name equals the production one.");
  if (cfg.d1.stagingId && cfg.d1.stagingId !== ZERO_ID && cfg.d1.stagingId === cfg.d1.productionId) bad("The staging D1 database id equals the production id. Never reuse a production id.");
  if (!cfg.r2.staging?.endsWith("-staging")) bad(`The staging R2 bucket name must end with -staging (found ${cfg.r2.staging ?? "none"}).`);
  if (cfg.r2.staging && cfg.r2.staging === cfg.r2.production) bad("The staging R2 bucket equals the production bucket.");
  if (cfg.vars.ENVIRONMENT !== "staging") bad('env.staging.vars.ENVIRONMENT must be "staging".');
  if (cfg.vars.RAZORPAY_MODE !== "test") bad('env.staging.vars.RAZORPAY_MODE must be "test".');
  if (!/^[^\s@,]+@[^\s@,]+$/.test((cfg.vars.STAGING_EMAIL_ALLOWLIST ?? "").split(/[,\s]+/)[0] ?? "")) bad("env.staging.vars.STAGING_EMAIL_ALLOWLIST must list at least one address (an empty list blocks every email).");
  if (cfg.prodVars && cfg.prodVars.ENVIRONMENT !== "production") bad('env.production.vars.ENVIRONMENT must be "production".');
  // Production may be "test" or "live" (the Worker itself refuses live anywhere but production, and requires an rzp_live_ key).
  if (cfg.prodVars && !["test", "live"].includes(cfg.prodVars.RAZORPAY_MODE)) bad('env.production.vars.RAZORPAY_MODE must be "test" or "live".');
  if (cfg.activeCronOnStaging) bad("A cron trigger is active on staging. Enable it only deliberately (docs/PHASE_2D_1_STAGING_REPORT.md).");
  if (cfg.activeCronOnProduction) bad("A cron trigger is active on the production Worker. It must stay disabled until approved.");
  if (requireDeployed) {
    if (!cfg.d1.stagingId || cfg.d1.stagingId === ZERO_ID || !UUID.test(cfg.d1.stagingId)) bad("The staging D1 database_id is still the placeholder. Run: npx wrangler d1 create phixl-commerce-staging, then paste the new id.");
    if (/REPLACE/i.test(cfg.vars.PUBLIC_API_BASE_URL ?? "") || !/^https:\/\//.test(cfg.vars.PUBLIC_API_BASE_URL ?? "")) bad("env.staging.vars.PUBLIC_API_BASE_URL is still the placeholder. Set it to the staging Worker's HTTPS origin.");
  }
  return problems;
}
