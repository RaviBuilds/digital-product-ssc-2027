#!/usr/bin/env node
/**
 * Verifies that the staging configuration in workers/commerce-api/wrangler.toml is isolated from production.
 * Reads one local file. Contacts nothing. Prints no secret.
 *
 *   node scripts/staging-check.mjs              checks isolation and that placeholders are replaced (deploy readiness)
 *   node scripts/staging-check.mjs --isolation  checks isolation only (placeholders allowed)
 */
import { parseFlags, run, stop } from "./lib/common.mjs";
import { checkStagingConfig, loadStagingConfig } from "./lib/staging.mjs";

async function main() {
  const { flags } = parseFlags(process.argv.slice(2), { isolation: "boolean" }, "Usage: staging-check.mjs [--isolation]");
  const cfg = loadStagingConfig();
  console.log(`Worker   staging=${cfg.worker.staging}  production=${cfg.worker.production}`);
  console.log(`D1       staging=${cfg.d1.stagingName}  production=${cfg.d1.productionName}`);
  console.log(`R2       staging=${cfg.r2.staging}  production=${cfg.r2.production}`);
  const problems = checkStagingConfig(cfg, { requireDeployed: !flags.isolation });
  if (problems.length) stop(1, `\nNOT READY:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  console.log("\nOK: staging is isolated from production and ready to deploy.");
}

run(main);
