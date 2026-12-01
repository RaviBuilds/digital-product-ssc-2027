/**
 * Shared helpers for the owner-controlled operator scripts (Phase 2D). Node 22.13+, no dependencies.
 * Nothing here prints a secret, a download token, a customer email or file contents.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const WORKER = join(ROOT, "workers", "commerce-api");
export const D1_DIR = join(WORKER, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");

/** Buckets are fixed here on purpose. A typo cannot point a staging run at the production bucket. */
export const BUCKETS = { local: "phixl-digital-products", staging: "phixl-digital-products-staging", production: "phixl-digital-products" };

/** Exit through the event loop, never process.exit(): exiting while a child process or socket is closing is unreliable on Windows. */
export class Exit extends Error {
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}
export function stop(code, message) {
  if (message) console.error(message);
  throw new Exit(code);
}
export function run(main) {
  main().catch((e) => {
    if (e instanceof Exit) process.exitCode = e.code;
    else {
      console.error(`Unexpected error: ${e?.message ?? e}`);
      process.exitCode = 1;
    }
  });
}

/** Minimal flag parser. `spec` maps --name to "string" or "boolean". Unknown flags are an error. */
export function parseFlags(argv, spec, usage) {
  const out = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      positional.push(a);
      continue;
    }
    const [name, inline] = a.slice(2).split(/=(.*)/s, 2);
    const kind = spec[name];
    if (!kind) stop(2, `Unknown argument "--${name}".\n${usage}`);
    if (kind === "boolean") out[name] = true;
    else {
      const v = inline ?? argv[++i];
      if (v === undefined || v.startsWith("--")) stop(2, `--${name} needs a value.\n${usage}`);
      out[name] = v;
    }
  }
  return { flags: out, positional };
}

export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const VERSION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

export function findLocalDb() {
  if (!existsSync(D1_DIR)) stop(1, "Local D1 state not found. Apply migrations first: npm run db:migrate:local (in workers/commerce-api).");
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite").map((f) => join(D1_DIR, f));
  const withOrders = files.filter((f) => {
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

/** Reads .dev.vars. Returns an object; values are never printed. */
export function readDevVars() {
  const file = join(WORKER, ".dev.vars");
  const vars = {};
  if (!existsSync(file)) return vars;
  for (const line of readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return vars;
}

/** Runs the project's own wrangler (no shell, no PATH lookup). */
export function wrangler(args, { input } = {}) {
  const bin = join(WORKER, "node_modules", "wrangler", "bin", "wrangler.js");
  if (!existsSync(bin)) stop(1, "wrangler is not installed. Run: npm --prefix workers/commerce-api install");
  const r = spawnSync(process.execPath, [bin, ...args], { cwd: WORKER, encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  return { status: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/**
 * A tiny D1 adapter with two backends: the LOCAL sqlite file, or a remote D1 through `wrangler d1 execute --remote`.
 * Remote SQL is built only from values validated by the caller (slugs, versions, hex digests, integers, ISO times).
 */
export function openD1(target) {
  if (target === "local") {
    const path = findLocalDb();
    const db = new DatabaseSync(path);
    db.exec("PRAGMA foreign_keys = ON;");
    return {
      label: "local D1",
      path,
      select: (sql, ...p) => db.prepare(sql).all(...p),
      /** One transaction. Returns the number of rows each statement changed. */
      transaction(stmts) {
        db.exec("BEGIN IMMEDIATE");
        try {
          const changes = stmts.map((s) => Number(db.prepare(s.sql).run(...(s.params ?? [])).changes));
          db.exec("COMMIT");
          return changes;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      },
      close: () => db.close(),
    };
  }
  const envArgs = target === "staging" ? ["--env", "staging"] : target === "production" ? ["--env", "production"] : [];
  const exec = (sql) => {
    const r = wrangler(["d1", "execute", "DB", "--remote", ...envArgs, "--json", "--command", sql]);
    if (r.status !== 0) stop(1, `wrangler d1 execute failed:\n${r.stderr.split("\n").slice(-6).join("\n")}`);
    try {
      return JSON.parse(r.stdout);
    } catch {
      stop(1, "Could not read wrangler's JSON output.");
    }
  };
  const inline = (sql, params = []) => {
    let i = 0;
    return sql.replace(/\?/g, () => {
      const v = params[i++];
      if (v === null || v === undefined) return "NULL";
      if (typeof v === "number") {
        if (!Number.isFinite(v)) stop(1, "Refusing a non-finite number in SQL.");
        return String(v);
      }
      if (!/^[A-Za-z0-9_.:@+-]{0,200}$/.test(String(v))) stop(1, "Refusing a value with unexpected characters in remote SQL.");
      return `'${String(v)}'`;
    });
  };
  return {
    label: `${target} D1 (remote)`,
    select: (sql, ...p) => exec(inline(sql, p))[0]?.results ?? [],
    transaction(stmts) {
      // wrangler runs a multi-statement command as one request. D1 applies it atomically per request.
      const body = stmts.map((s) => inline(s.sql, s.params ?? []).replace(/;\s*$/, "")).join(";\n");
      const res = exec(body);
      return res.map((r) => Number(r?.meta?.changes ?? 0));
    },
    close() {},
  };
}

export function r2Args(target) {
  return target === "local" ? ["--local"] : target === "staging" ? ["--remote", "--env", "staging"] : ["--remote", "--env", "production"];
}
