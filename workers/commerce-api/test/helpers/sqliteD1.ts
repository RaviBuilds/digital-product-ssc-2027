/**
 * Test-only D1 adapter over Node's built-in SQLite. It runs the real migration files, so the
 * atomic conditional UPDATE/INSERT statements are exercised against a real SQL engine.
 * Not used by production code.
 */
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");

type Param = string | number | null;
const returnsRows = (sql: string) => /^\s*select/i.test(sql) || /\breturning\b/i.test(sql);

export function createTestDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const migrationsDir = fileURLToPath(new URL("../../migrations/", import.meta.url));
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(migrationsDir + file, "utf8"));
  }

  function statement(sql: string, params: Param[] = []) {
    const run = () => {
      const stmt = sqlite.prepare(sql);
      if (returnsRows(sql)) {
        const results = stmt.all(...params) as unknown[];
        return { success: true, results, meta: { changes: results.length } };
      }
      // Mirrors D1, where meta.changes also counts rows written by triggers (SQLite total_changes delta), unlike
      // sqlite3_changes(), which Node reports. A statement that fires a trigger therefore reports more than one change.
      const total = () => Number((sqlite.prepare("SELECT total_changes() AS n").get() as { n: number | bigint }).n);
      const before = total();
      stmt.run(...params);
      return { success: true, results: [] as unknown[], meta: { changes: total() - before } };
    };
    const self = {
      sql,
      params,
      bind: (...p: Param[]) => statement(sql, p),
      first: async (col?: string) => {
        const row = (sqlite.prepare(sql).get(...params) as Record<string, unknown> | undefined) ?? null;
        return col && row ? row[col] : row;
      },
      all: async () => run(),
      run: async () => run(),
      _run: run,
    };
    return self;
  }

  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (stmts: ReturnType<typeof statement>[]) => {
      sqlite.exec("BEGIN");
      try {
        const out = stmts.map((s) => s._run());
        sqlite.exec("COMMIT");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };

  return {
    db: db as unknown as D1Database,
    sqlite,
    /** Every stored cell value as a string, for "no plaintext OTP anywhere" checks. */
    allCellValues(): string[] {
      const tables = sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as { name: string }[];
      return tables.flatMap((t) =>
        (sqlite.prepare(`SELECT * FROM ${t.name}`).all() as Record<string, unknown>[]).flatMap((r) =>
          Object.values(r).map((v) => String(v)),
        ),
      );
    },  };
}

export interface FixtureAsset {
  slug: string;
  label: string;
  fileName: string;
  contentType: string;
  r2Key: string;
  sortOrder: number;
  sizeBytes: number;
}

/** Three harmless fixture assets. The count is data: nothing in the Worker assumes two or three. */
export const SSC_FIXTURE_ASSETS: FixtureAsset[] = [
  { slug: "a4", label: "A4 PDF", fileName: "ssc-2027-planner-a4.pdf", contentType: "application/pdf", r2Key: "products/ssc-2027/v1.1/planner-a4.pdf", sortOrder: 0, sizeBytes: 2048 },
  { slug: "phone", label: "Phone PDF", fileName: "ssc-2027-planner-phone.pdf", contentType: "application/pdf", r2Key: "products/ssc-2027/v1.1/planner-phone.pdf", sortOrder: 1, sizeBytes: 3072 },
  { slug: "html", label: "Searchable HTML companion", fileName: "ssc-2027-planner-searchable.html", contentType: "text/html", r2Key: "products/ssc-2027/v1.1/planner-searchable.html", sortOrder: 2, sizeBytes: 1024 },
];

/**
 * Creates a release with uploaded-and-checksummed assets, then optionally publishes it (the real triggers run).
 * Returns the release id.
 */
export function seedRelease(
  sqlite: ReturnType<typeof createTestDb>["sqlite"],
  o: { productId: string; version: string; assets: FixtureAsset[]; status?: "draft" | "published" | "superseded"; current?: boolean },
): string {
  const id = `rel_${o.productId}_${o.version}`;
  sqlite
    .prepare("INSERT INTO product_releases (id, product_id, version, is_current) VALUES (?, ?, ?, ?)")
    .run(id, o.productId, o.version, o.current === false ? 0 : 1);
  for (const a of o.assets) {
    sqlite
      .prepare(
        `INSERT INTO product_assets (id, product_id, release_id, slug, label, file_name, content_type, r2_key, sort_order, size_bytes, sha256, uploaded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(`asset_${id}_${a.slug}`, o.productId, id, a.slug, a.label, a.fileName, a.contentType, a.r2Key, a.sortOrder, a.sizeBytes, "a".repeat(64), "2030-01-01T00:00:00.000Z");
  }
  const status = o.status ?? "published";
  if (status !== "draft") sqlite.prepare("UPDATE product_releases SET status = ?, released_at = ? WHERE id = ?").run("published", "2030-01-01T00:00:00.000Z", id);
  if (status === "superseded") sqlite.prepare("UPDATE product_releases SET status = ? WHERE id = ?").run("superseded", id);
  return id;
}

export function seedSscProduct(
  sqlite: ReturnType<typeof createTestDb>["sqlite"],
  over: { active?: number; release?: "published" | "draft" | "none"; assets?: FixtureAsset[] } = {},
) {
  sqlite
    .prepare(
      `INSERT INTO products (id, slug, domain, name, description, price_paise, currency, active, current_release, config_json)
       VALUES (?, ?, ?, ?, ?, 14900, 'INR', ?, 'v1.1', ?)`,
    )
    .run(
      "prod_ssc_2027",
      "ssc-2027",
      "ssc.phixl.online",
      "SSC 2027 Marathi Study Planner",
      "d",
      over.active ?? 1,
      JSON.stringify({ email: { fromAddress: "orders@mail.phixl.online", replyTo: "write2ravi14@gmail.com", supportEmail: "s@example.test" } }),
    );
  sqlite
    .prepare(
      `INSERT INTO products (id, slug, domain, name, description, price_paise, currency, active, current_release, config_json)
       VALUES ('prod_other', 'other-product', 'other.phixl.online', 'Other', 'd', 5000, 'INR', 1, 'v1.0', '{}')`,
    )
    .run();
  if ((over.release ?? "published") !== "none") {
    seedRelease(sqlite, { productId: "prod_ssc_2027", version: "v1.1", assets: over.assets ?? SSC_FIXTURE_ASSETS, status: over.release === "draft" ? "draft" : "published" });
  }
}
