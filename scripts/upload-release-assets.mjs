#!/usr/bin/env node
/**
 * OWNER-CONTROLLED upload of one product release's files to the PRIVATE R2 bucket. Nothing runs automatically.
 *
 *   node scripts/upload-release-assets.mjs --product <slug> --release <version> --dir <folder> --target local|staging|production [--dry-run]
 *   (production additionally needs: --confirm-production <slug>@<version>)
 *
 * What it does, in order, for the release's active assets as recorded in D1 (it never hard-codes a file list):
 *   1. Validates the product slug and release version and loads the asset list from D1 (product_assets).
 *   2. Requires the release to be a DRAFT. A published release is immutable; a replacement must be a NEW release version.
 *   3. For each asset, finds the file in --dir named like the last segment of its R2 key (for example planner-a4.pdf).
 *   4. Checks the file is present, non-empty, within the size cap, and really is the expected type (PDF: %PDF- header and
 *      %%EOF trailer; HTML: valid UTF-8 starting with <!doctype html> or <html>). The expected type is the content_type in D1.
 *   5. Computes the SHA-256 checksum.
 *   6. Refuses to overwrite: if D1 already records an upload, or the R2 key already holds an object, the run stops unless the
 *      stored object has exactly the same SHA-256 (then it is reported as already uploaded and verified).
 *   7. Uploads to the private bucket with its Content-Type, then downloads the object again and compares the SHA-256.
 *   8. Records size_bytes, sha256 and uploaded_at in D1 (only while the release is a draft).
 * --dry-run does steps 1-6 and writes nothing. File contents are never printed.
 *
 * Targets: local = the local wrangler R2 and D1 state; staging = bucket phixl-digital-products-staging and the staging D1;
 * production = bucket phixl-digital-products and the production D1. Buckets are fixed in scripts/lib/common.mjs.
 * Do not upload pre-publication candidate files to production. Use harmless fixtures for local and staging tests.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { BUCKETS, SLUG, VERSION, openD1, parseFlags, r2Args, run, stop, wrangler } from "./lib/common.mjs";

const USAGE =
  "Usage: node scripts/upload-release-assets.mjs --product <slug> --release <version> --dir <folder> --target local|staging|production [--dry-run] [--max-mb <n>] [--confirm-production <slug>@<version>]";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Content checks by the content_type recorded in D1. Unknown types are refused rather than guessed. */
function validateContent(contentType, bytes) {
  if (contentType === "application/pdf") {
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return "does not start with %PDF-";
    if (!bytes.subarray(Math.max(0, bytes.length - 2048)).toString("latin1").includes("%%EOF")) return "has no %%EOF trailer (truncated?)";
    return null;
  }
  if (contentType === "text/html") {
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return "is not valid UTF-8";
    }
    return /^\uFEFF?\s*(<!doctype\s+html|<html)/i.test(text) ? null : "does not start with <!doctype html> or <html>";
  }
  return `has content type ${contentType}, which this script has no validator for`;
}

function r2Get(target, key, outFile) {
  const r = wrangler(["r2", "object", "get", `${BUCKETS[target]}/${key}`, "--file", outFile, ...r2Args(target)]);
  if (r.status === 0) return { exists: true };
  if (/does not exist|NoSuchKey|not found|404/i.test(r.stderr + r.stdout)) return { exists: false };
  stop(1, `Could not read ${key} from R2:\n${r.stderr.split("\n").slice(-4).join("\n")}`);
}

async function main() {
  const { flags } = parseFlags(process.argv.slice(2), { product: "string", release: "string", dir: "string", target: "string", "dry-run": "boolean", "max-mb": "string", "confirm-production": "string" }, USAGE);
  const { product, release, dir, target } = flags;
  if (!product || !SLUG.test(product)) stop(2, `--product must be a product slug.\n${USAGE}`);
  if (!release || !VERSION.test(release)) stop(2, `--release must be a release version such as v1.1.\n${USAGE}`);
  if (!dir) stop(2, `--dir is required.\n${USAGE}`);
  if (!["local", "staging", "production"].includes(target)) stop(2, `--target must be local, staging or production.\n${USAGE}`);
  if (target === "production" && flags["confirm-production"] !== `${product}@${release}`) {
    stop(2, `Refusing: uploading to the PRODUCTION bucket needs --confirm-production ${product}@${release}. Do not upload pre-publication candidate files.`);
  }
  const dryRun = Boolean(flags["dry-run"]);
  const maxBytes = Math.min(Math.max(Number.parseFloat(flags["max-mb"] ?? "50"), 0.001), 200) * 1024 * 1024;
  const sourceDir = resolve(dir);
  if (!existsSync(sourceDir)) stop(1, `Folder not found: ${sourceDir}`);

  const d1 = openD1(target);
  try {
    const rel = d1.select(
      `SELECT r.id AS release_id, r.status, p.id AS product_id FROM product_releases r JOIN products p ON p.id = r.product_id WHERE p.slug = ? AND r.version = ?`,
      product,
      release,
    )[0];
    if (!rel) stop(1, `No release ${product}@${release} in ${d1.label}. Seed it first.`);
    if (rel.status !== "draft") stop(1, `Release ${product}@${release} is ${rel.status}. Its assets are immutable. A replacement must be a NEW release version.`);

    const assets = d1.select(
      `SELECT id, slug, file_name, content_type, r2_key, size_bytes, sha256, uploaded_at FROM product_assets WHERE release_id = ? AND active = 1 ORDER BY sort_order, slug`,
      rel.release_id,
    );
    if (assets.length === 0) stop(1, "The release has no active assets in D1.");
    console.log(`${dryRun ? "DRY RUN. " : ""}${product}@${release} -> ${BUCKETS[target]} (${target}), ${assets.length} asset(s), ${d1.label}`);

    // Phase 1: validate everything before touching R2.
    const plan = [];
    const problems = [];
    for (const a of assets) {
      const name = basename(a.r2_key);
      const file = join(sourceDir, name);
      if (!existsSync(file)) {
        problems.push(`${a.slug}: file ${name} is missing from ${sourceDir}`);
        continue;
      }
      const size = statSync(file).size;
      if (size === 0) problems.push(`${a.slug}: ${name} is empty`);
      else if (size > maxBytes) problems.push(`${a.slug}: ${name} is ${size} bytes, over the ${Math.round(maxBytes / 1048576)} MB cap (--max-mb)`);
      else {
        const bytes = readFileSync(file);
        const why = validateContent(a.content_type, bytes);
        if (why) problems.push(`${a.slug}: ${name} ${why}`);
        else if (a.size_bytes !== null && a.size_bytes !== size) problems.push(`${a.slug}: size ${size} differs from the ${a.size_bytes} recorded in D1`);
        else plan.push({ a, file, size, digest: sha256(bytes) });
      }
    }
    if (problems.length) stop(1, `Not uploading. Fix these first:\n${problems.map((p) => `  - ${p}`).join("\n")}`);

    // Phase 2: refuse to overwrite. An identical existing object is reported, a different one stops the run.
    const tmp = mkdtempSync(join(tmpdir(), "phixl-r2-"));
    try {
      const todo = [];
      for (const p of plan) {
        const probe = join(tmp, `${p.a.slug}.probe`);
        const existing = r2Get(target, p.a.r2_key, probe);
        if (existing.exists) {
          const same = sha256(readFileSync(probe)) === p.digest;
          if (!same) stop(1, `Refusing to overwrite ${p.a.r2_key}: the bucket already holds a DIFFERENT object. Replacing a release asset needs a new release version.`);
          console.log(`  ${p.a.slug.padEnd(8)} already uploaded and identical (sha256 ${p.digest.slice(0, 12)}...)`);
          if (p.a.uploaded_at === null) todo.push({ ...p, onlyRecord: true });
        } else {
          if (p.a.uploaded_at !== null) stop(1, `D1 says ${p.a.slug} was uploaded at ${p.a.uploaded_at} but the bucket has no such object. Investigate before uploading again.`);
          todo.push(p);
          console.log(`  ${p.a.slug.padEnd(8)} ${String(p.size).padStart(10)} bytes  ${p.a.content_type}  sha256 ${p.digest.slice(0, 12)}...  -> ${p.a.r2_key}`);
        }
      }
      if (dryRun) {
        console.log(`\nDRY RUN OK. ${todo.length} object(s) would be written. Nothing was changed.`);
        return;
      }

      // Phase 3: upload, verify by reading back, then record in D1.
      for (const p of todo) {
        if (!p.onlyRecord) {
          const put = wrangler(["r2", "object", "put", `${BUCKETS[target]}/${p.a.r2_key}`, "--file", p.file, "--content-type", p.a.content_type, ...r2Args(target)]);
          if (put.status !== 0) stop(1, `Upload of ${p.a.slug} failed:\n${put.stderr.split("\n").slice(-4).join("\n")}`);
          const back = join(tmp, `${p.a.slug}.verify`);
          if (!r2Get(target, p.a.r2_key, back).exists || sha256(readFileSync(back)) !== p.digest) {
            stop(1, `Verification FAILED for ${p.a.slug}: the stored object does not match the file. D1 was not updated for it.`);
          }
        }
        const [changed] = d1.transaction([
          { sql: "UPDATE product_assets SET size_bytes = ?, sha256 = ?, uploaded_at = ? WHERE id = ? AND uploaded_at IS NULL", params: [p.size, p.digest, new Date().toISOString(), p.a.id] },
        ]);
        console.log(`  ${p.a.slug.padEnd(8)} ${p.onlyRecord ? "recorded" : "uploaded"} and verified${changed === 1 ? "" : " (D1 unchanged)"}`);
      }
      console.log(`\nDone. Next: node scripts/release-admin.mjs status --product ${product} --target ${target}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } finally {
    d1.close();
  }
}

run(main);
