import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bytesToBase64, encodedSize, planAttachments, parseProductEmailConfig, buildConfirmationEmail } from "../src/confirmationEmail";
import { contentDisposition } from "../src/downloads";
import { deriveDownloadToken, hashDownloadToken, ensureActiveToken } from "../src/downloadTokens";
import { ENQUEUE_FULFILMENT_JOB } from "../src/paymentCore";
import { REQUEUE_FAILED_JOB, reissueStatements, resendStatements } from "../src/fulfilmentCore";
import { ResendProvider, EmailDeliveryError } from "../src/email";
import { SSC_FIXTURE_ASSETS } from "./helpers/sqliteD1";
import { PAY, REF, RZ_ORDER, TOKEN_SECRET, harness, paidAndFulfilled, type Harness } from "./helpers/fulfilmentHarness";

const dir = fileURLToPath(new URL("../migrations/", import.meta.url));
const migrations = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const run = (db: DatabaseSync, file: string) => db.exec(readFileSync(dir + file, "utf8"));

// ------------------------------------------------------------------------------------------------ migration safety

describe("migration 0005 on existing data", () => {
  function legacy() {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const f of migrations.slice(0, 4)) run(db, f);
    // The shape of the real local database: a draft v1.1 release with two assets and one paid test order.
    db.exec(`INSERT INTO products (id, slug, domain, name, description, price_paise, current_release) VALUES ('prod_ssc_2027','ssc-2027','ssc.phixl.online','SSC','d',9900,'v1.1')`);
    db.exec(`INSERT INTO product_releases (id, product_id, version, is_current) VALUES ('rel_ssc-2027_v1.1','prod_ssc_2027','v1.1',1)`);
    db.exec(`INSERT INTO product_assets (id, product_id, release_id, slug, label, file_name, content_type, r2_key) VALUES
      ('a1','prod_ssc_2027','rel_ssc-2027_v1.1','a4','A4 PDF','a4.pdf','application/pdf','products/ssc-2027/v1.1/planner-a4.pdf'),
      ('a2','prod_ssc_2027','rel_ssc-2027_v1.1','phone','Phone PDF','phone.pdf','application/pdf','products/ssc-2027/v1.1/planner-phone.pdf')`);
    db.exec(`INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency, status, razorpay_order_id, paid_at, idempotency_key, created_at, updated_at)
             VALUES ('ord_1','${REF}','prod_ssc_2027','ssc-2027','v1.1','buyer@example.test',9900,'INR','paid','${RZ_ORDER}','2026-11-26T13:56:52.084Z','key_0123456789abcdef','2026-11-26T13:00:00.000Z','2026-11-26T13:56:52.084Z')`);
    db.exec(`INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency, signature_verified, confirmed_via, captured_at)
             VALUES ('p1','ord_1','${PAY}','${RZ_ORDER}','captured',9900,'INR',1,'reconciliation','2026-11-26T13:22:31.000Z')`);
    return db;
  }

  it("changes no existing order, payment, release or asset value; only the new pin column is filled", () => {
    const db = legacy();
    const snap = (t: string) => db.prepare(`SELECT * FROM ${t}`).all() as Record<string, unknown>[];
    const before = { orders: snap("orders"), payments: snap("payments"), assets: snap("product_assets"), releases: snap("product_releases") };
    run(db, migrations[4]);
    for (const t of ["orders", "payments", "product_assets", "product_releases"] as const) {
      const key = t === "product_assets" ? "assets" : t === "product_releases" ? "releases" : t;
      expect(snap(t)).toHaveLength(before[key].length);
      for (const [i, row] of before[key].entries()) expect(snap(t)[i]).toMatchObject(row);
    }
    expect(db.prepare("SELECT product_release_id, status_token_hash FROM orders").get()).toEqual({ product_release_id: "rel_ssc-2027_v1.1", status_token_hash: null });
    expect(db.prepare("SELECT status FROM product_releases").get()).toEqual({ status: "draft" });
  });

  it("leaves the legacy paid order with no job, no token and no email, and no way to fulfil it from a draft", () => {
    const db = legacy();
    run(db, migrations[4]);
    expect(db.prepare("SELECT count(*) AS c FROM fulfilment_jobs").get()).toEqual({ c: 0 });
    expect(db.prepare("SELECT count(*) AS c FROM download_tokens").get()).toEqual({ c: 0 });
    // Even the explicit enqueue statement refuses it: the release is a draft.
    const r = db.prepare(ENQUEUE_FULFILMENT_JOB).run("ord_1", "2030-01-01T00:00:00.000Z");
    expect(Number(r.changes)).toBe(0);
    expect(db.prepare("SELECT count(*) AS c FROM fulfilment_jobs").get()).toEqual({ c: 0 });
  });

  it("applies cleanly from an empty database", () => {
    const db = new DatabaseSync(":memory:");
    for (const f of migrations) run(db, f);
    expect(db.prepare("SELECT count(*) AS c FROM fulfilment_jobs").get()).toEqual({ c: 0 });
  });
});

// ------------------------------------------------------------------------------------------------ database guard rails

describe("release and asset guard rails (database triggers)", () => {
  const draft = async () => harness({ release: "draft", seedOrder: false });
  const rel = (h: Harness) => h.releaseFor()!;

  it("a draft release can be edited freely", async () => {
    const h = await draft();
    expect(() => h.sqlite.prepare("UPDATE product_assets SET label = 'Renamed' WHERE slug='a4'").run()).not.toThrow();
    expect(() => h.sqlite.prepare("DELETE FROM product_assets WHERE slug='html'").run()).not.toThrow();
  });

  it("publishing needs assets, and every asset uploaded and checksummed", async () => {
    const h = await draft();
    h.sqlite.prepare("UPDATE product_assets SET sha256 = NULL WHERE slug='phone'").run();
    expect(() => h.sqlite.prepare("UPDATE product_releases SET status='published' WHERE id=?").run(rel(h))).toThrow(/cannot be published/);
    h.sqlite.prepare("UPDATE product_assets SET sha256 = ? WHERE slug='phone'").run("b".repeat(64));
    h.sqlite.prepare("UPDATE product_assets SET uploaded_at = NULL WHERE slug='a4'").run();
    expect(() => h.sqlite.prepare("UPDATE product_releases SET status='published' WHERE id=?").run(rel(h))).toThrow(/cannot be published/);
    h.sqlite.prepare("UPDATE product_assets SET uploaded_at = '2030-01-01T00:00:00.000Z' WHERE slug='a4'").run();
    expect(() => h.sqlite.prepare("UPDATE product_releases SET status='published' WHERE id=?").run(rel(h))).not.toThrow();
  });

  it("a release with no assets cannot be published", async () => {
    const h = await draft();
    h.sqlite.prepare("DELETE FROM product_assets").run();
    expect(() => h.sqlite.prepare("UPDATE product_releases SET status='published'").run()).toThrow(/cannot be published/);
  });

  it("assets of a published release are immutable: no update, insert or delete, so the purchased manifest cannot change", async () => {
    const h = await harness({ seedOrder: false });
    expect(() => h.sqlite.prepare("UPDATE product_assets SET r2_key = 'products/x' WHERE slug='a4'").run()).toThrow(/immutable/);
    expect(() => h.sqlite.prepare("UPDATE product_assets SET active = 0 WHERE slug='a4'").run()).toThrow(/immutable/);
    expect(() => h.sqlite.prepare("UPDATE product_assets SET sha256 = ? WHERE slug='a4'").run("c".repeat(64))).toThrow(/immutable/);
    expect(() => h.sqlite.prepare("DELETE FROM product_assets WHERE slug='a4'").run()).toThrow(/cannot delete/);
    expect(() =>
      h.sqlite.prepare("INSERT INTO product_assets (id, product_id, release_id, slug, label, file_name, content_type, r2_key) VALUES ('n','prod_ssc_2027',?,'extra','E','e.pdf','application/pdf','k/e')").run(rel(h)),
    ).toThrow(/cannot add assets/);
    expect(h.count("product_assets")).toBe(3);
  });

  it("a release only moves forward: draft -> published -> superseded, never back", async () => {
    const h = await harness({ seedOrder: false });
    expect(() => h.sqlite.prepare("UPDATE product_releases SET status='draft'").run()).toThrow(/invalid release status/);
    expect(() => h.sqlite.prepare("UPDATE product_releases SET status='superseded'").run()).not.toThrow();
    expect(() => h.sqlite.prepare("UPDATE product_releases SET status='published'").run()).toThrow(/invalid release status/);
    const d = await draft();
    expect(() => d.sqlite.prepare("UPDATE product_releases SET status='superseded'").run()).toThrow(/invalid release status/);
  });

  it("a superseded release is still delivered to the customers who bought it, but is not sold to new ones", async () => {
    const h = await harness();
    h.sqlite.prepare("UPDATE product_releases SET status='superseded', is_current=0").run();
    await h.verify();
    await h.runOutbox();
    expect(h.mail.delivered.size).toBe(1);
  });

  it("there is at most one active token and one automatic job per order", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    expect(() => h.sqlite.prepare("INSERT INTO download_tokens (id, order_id, product_id, token_hash, expires_at) VALUES ('t2','ord_1','prod_ssc_2027','x','2031-01-01T00:00:00.000Z')").run()).toThrow(/UNIQUE/);
    expect(() =>
      h.sqlite.prepare("INSERT INTO fulfilment_jobs (id, order_id, job_type, job_key, next_attempt_at, created_at, updated_at) VALUES ('j2','ord_1','order_confirmation','another-key','x','x','x')").run(),
    ).toThrow(/UNIQUE/);
  });
});

// ------------------------------------------------------------------------------------------------ attachment policy

describe("attachment size policy", () => {
  const MB = 1024 * 1024;
  const assets = (...sizes: number[]) => sizes.map((s, i) => ({ slug: `s${i}`, sizeBytes: s }));

  it("computes the Base64 size including MIME line breaks (never an underestimate)", () => {
    for (const n of [0, 1, 2, 3, 100, 1000, 3 * MB + 1]) {
      const real = bytesToBase64(new Uint8Array(n).fill(7)).length;
      expect(encodedSize(n)).toBeGreaterThanOrEqual(real);
      expect(encodedSize(n)).toBeLessThanOrEqual(Math.ceil(real * 1.03) + 4);
    }
    expect(bytesToBase64(new Uint8Array([1, 2, 3, 250]))).toBe(Buffer.from([1, 2, 3, 250]).toString("base64"));
    expect(bytesToBase64(new Uint8Array(200_000).fill(9))).toBe(Buffer.alloc(200_000, 9).toString("base64")); // larger than one chunk
  });

  it("attaches everything that fits", () => {
    expect(planAttachments(assets(2 * MB, 3 * MB, 1 * MB))).toMatchObject({ mode: "all", attachSlugs: ["s0", "s1", "s2"] });
  });

  it("drops the lowest-priority file first: both PDFs attached, the third becomes a link", () => {
    // 10 + 10 + 5 MiB is 25 MiB raw but about 35.4 MB after Base64, over the 34 MB budget (85% of 40 MB).
    const plan = planAttachments(assets(10 * MB, 10 * MB, 5 * MB), { providerLimitBytes: 40_000_000, maxRawBytes: 40 * MB });
    expect(plan).toMatchObject({ mode: "partial", attachSlugs: ["s0", "s1"] });
  });

  it("the estimated message size never exceeds the provider limit, using Base64 expansion", () => {
    const sizes = [8 * MB, 8 * MB, 8 * MB, 8 * MB];
    const plan = planAttachments(assets(...sizes), { providerLimitBytes: 40_000_000, maxRawBytes: 100 * MB });
    expect(plan.estimatedMessageBytes).toBeLessThanOrEqual(40_000_000);
    // 8 MiB raw is about 11.5 MB encoded: two fit under the 34 MB budget, three do not.
    expect(plan.attachSlugs).toHaveLength(2);
  });

  it("uses a prefix: a small low-priority file never jumps ahead of a large high-priority one", () => {
    expect(planAttachments(assets(30 * MB, 1 * MB), { providerLimitBytes: 40_000_000, maxRawBytes: 100 * MB })).toMatchObject({ mode: "links_only", attachSlugs: [] });
  });

  it("respects the Worker memory cap and an empty product", () => {
    expect(planAttachments(assets(4 * MB, 4 * MB), { maxRawBytes: 5 * MB }).attachSlugs).toEqual(["s0"]);
    expect(planAttachments([])).toMatchObject({ mode: "links_only", attachSlugs: [] });
  });
});

describe("email content helpers", () => {
  it("reads sender, reply-to, support and subject prefix from product config with safe defaults", () => {
    expect(parseProductEmailConfig(JSON.stringify({ email: { fromAddress: "a@b.example", replyTo: "r@b.example", supportEmail: "s@b.example", subjectPrefix: "P" } }), "N")).toEqual({
      fromAddress: "a@b.example", replyTo: "r@b.example", supportEmail: "s@b.example", subjectPrefix: "P",
    });
    expect(parseProductEmailConfig("not json", "Name")).toEqual({ fromAddress: "orders@mail.phixl.online", replyTo: "", supportEmail: "", subjectPrefix: "Name" });
    expect(parseProductEmailConfig(JSON.stringify({ email: { fromAddress: "bad address <x>" } }), "N").fromAddress).toBe("orders@mail.phixl.online");
  });

  it("escapes product and file names in the HTML body", () => {
    const m = buildConfirmationEmail({
      productName: `<script>alert(1)</script>`, orderReference: REF, amountPaise: 9900, currency: "INR", paidAt: null,
      assets: [{ slug: "a", label: `A & "B"`, fileName: "<b>.pdf", contentType: "application/pdf", url: "https://api.phixl.online/v1/download/x/a", attached: false }],
      linksExpireAt: "2030-01-04T00:00:00.000Z", maxDownloads: 10,
      config: { fromAddress: "o@x.example", replyTo: "", supportEmail: "", subjectPrefix: "P" },
    });
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.html).toContain("A &amp; &quot;B&quot;");
  });

  const bundleAsset = (slug: string, label: string) => ({ slug, label, fileName: `${slug}.pdf`, contentType: "application/pdf", url: `https://api.phixl.online/v1/download/x/${slug}`, attached: false });
  const emailBase = {
    productName: "P", orderReference: REF, amountPaise: 9900, currency: "INR", paidAt: null, linksExpireAt: "2030-01-04T00:00:00.000Z", maxDownloads: 10,
    config: { fromAddress: "o@x.example", replyTo: "", supportEmail: "", subjectPrefix: "P" },
  };

  it("groups a 6-file bundle into a Marathi Medium section and a Semi-English section, in order", () => {
    const slugs = ["a4", "phone", "html", "a4-semi", "phone-semi", "html-semi"];
    const m = buildConfirmationEmail({ ...emailBase, assets: slugs.map((s) => bundleAsset(s, s)) });
    for (const body of [m.html, m.text]) {
      const mr = body.indexOf("मराठी माध्यम (Marathi Medium)");
      const semi = body.indexOf("Semi-English (Maths & Science in English)".replace("&", body === m.html ? "&amp;" : "&"));
      expect(mr).toBeGreaterThan(-1);
      expect(semi).toBeGreaterThan(mr);
      // each file sits under its own heading
      expect(body.indexOf("/a4-semi")).toBeGreaterThan(semi);
      expect(body.indexOf("/html\"") === -1 ? body.indexOf("/html\n") : body.indexOf("/html\"")).toBeLessThan(semi);
    }
    expect(slugs.every((s) => m.text.includes(`/${s}`))).toBe(true);
  });

  it("keeps the flat list for releases without Semi-English files (v1.1 / v1.2 orders)", () => {
    const m = buildConfirmationEmail({ ...emailBase, assets: ["a4", "phone", "html"].map((s) => bundleAsset(s, s)) });
    expect(m.html).not.toContain("Marathi Medium");
    expect(m.text).not.toContain("Semi-English");
  });

  it("Content-Disposition cannot be split or injected through a file name", () => {
    const h = contentDisposition('evil"\r\nSet-Cookie: x=1.pdf');
    expect(h).not.toMatch(/[\r\n]/);
    expect(h.startsWith("attachment;")).toBe(true);
    expect(h.match(/"/g)).toHaveLength(2);
    expect(contentDisposition("planner ₹99.pdf")).toContain("filename*=UTF-8''planner%20%E2%82%B999.pdf");
  });
});

// ------------------------------------------------------------------------------------------------ download tokens

describe("download token design", () => {
  it("is unguessable, stable for one row, different per row, and only its keyed hash is a lookup key", async () => {
    const a = await deriveDownloadToken(TOKEN_SECRET, "dlt_aaa");
    expect(a).toMatch(/^[0-9a-f]{64}/);
    expect(await deriveDownloadToken(TOKEN_SECRET, "dlt_aaa")).toBe(a);
    expect(await deriveDownloadToken(TOKEN_SECRET, "dlt_bbb")).not.toBe(a);
    expect(await deriveDownloadToken("other-secret", "dlt_aaa")).not.toBe(a);
    expect(await hashDownloadToken(TOKEN_SECRET, a)).not.toBe(a);
  });

  it("creating the token is idempotent under concurrency: one row, one value", async () => {
    const h = await harness();
    h.markPaid();
    const args = { orderId: "ord_1", productId: "prod_ssc_2027", releaseId: h.releaseFor()!, now: new Date(h.clock.now), ttlHours: 72, maxDownloads: 10 };
    const results = await Promise.all(Array.from({ length: 6 }, () => ensureActiveToken(h.db, TOKEN_SECRET, args)));
    expect(new Set(results.map((r) => r.token)).size).toBe(1);
    expect(h.count("download_tokens")).toBe(1);
  });

  it("refuses to create a token for an order that is not paid", async () => {
    const h = await harness();
    await expect(ensureActiveToken(h.db, TOKEN_SECRET, { orderId: "ord_1", productId: "prod_ssc_2027", releaseId: h.releaseFor()!, now: new Date(h.clock.now), ttlHours: 72, maxDownloads: 10 })).rejects.toThrow();
    expect(h.count("download_tokens")).toBe(0);
  });

  it("rotating DOWNLOAD_TOKEN_SECRET invalidates issued tokens, and the job fails loudly instead of emailing a dead link", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    expect((await h.download(token, "a4")).status).toBe(200);
    // Operator restarts a failed job under a rotated secret.
    h.sqlite.prepare("UPDATE fulfilment_jobs SET status='pending', next_attempt_at='2000-01-01T00:00:00.000Z', attempts=0").run();
    const rotated = h.fctx({ tokenSecret: "a-new-rotated-secret" });
    const { processFulfilmentJobs } = await import("../src/fulfilment");
    expect(await processFulfilmentJobs(rotated)).toMatchObject({ failed: 1 });
    expect(h.one("SELECT last_error_code FROM fulfilment_jobs").last_error_code).toBe("token_secret_mismatch");
    expect(h.mail.calls).toHaveLength(1);
  });
});

// ------------------------------------------------------------------------------------------------ operator procedures

describe("operator procedures: resend, reissue, requeue", () => {
  const exec = (h: Harness, stmts: { sql: string; params: (string | number | null)[] }[]) => {
    h.sqlite.exec("BEGIN");
    for (const s of stmts) h.sqlite.prepare(s.sql).run(...s.params);
    h.sqlite.exec("COMMIT");
  };
  const now = (h: Harness) => new Date(h.clock.now).toISOString();

  it("resend sends a second email on purpose, with a NEW idempotency key, and keeps the same token", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    exec(h, resendStatements("ord_1", now(h), "req1"));
    expect(h.count("fulfilment_jobs")).toBe(2);
    await h.runOutbox();
    expect(h.mail.calls).toHaveLength(2);
    expect(h.mail.calls[1].idempotencyKey).toBe("operator_resend:ord_1:req1:0");
    expect(h.mail.calls[1].idempotencyKey).not.toBe(h.mail.calls[0].idempotencyKey);
    expect(h.mail.delivered.size).toBe(2);
    expect(h.tokenFromEmail(1)).toBe(token);
    expect(h.count("download_tokens")).toBe(1);
  });

  it("asking for the same resend twice queues it once", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    exec(h, resendStatements("ord_1", now(h), "same"));
    exec(h, resendStatements("ord_1", now(h), "same"));
    expect(h.count("fulfilment_jobs", "job_type='operator_resend'")).toBe(1);
  });

  it("reissue replaces a token whose allowance is used up: the old link stops, a new one works, and it is emailed", async () => {
    const h = await harness({ env: { DOWNLOAD_MAX_COUNT: "1" } });
    const { token: oldToken } = await paidAndFulfilled(h);
    expect((await h.download(oldToken, "a4")).status).toBe(200);
    expect((await h.download(oldToken, "a4")).status).toBe(429);

    exec(h, reissueStatements("ord_1", now(h), "reissue1"));
    expect(h.one("SELECT revoked_reason FROM download_tokens WHERE revoked_at IS NOT NULL").revoked_reason).toBe("reissued");
    expect((await h.download(oldToken, "a4")).status).toBe(403);
    await h.runOutbox();
    const newToken = h.tokenFromEmail(1);
    expect(newToken).toMatch(/^[0-9a-f]{64}$/);
    expect(newToken).not.toBe(oldToken);
    expect(h.count("download_tokens")).toBe(2);
    expect(h.count("download_tokens", "revoked_at IS NULL")).toBe(1);
    expect((await h.download(newToken, "a4")).status).toBe(200);
  });

  it("reissue and resend are refused for an unpaid, refunded or draft-release order", async () => {
    const unpaid = await harness();
    exec(unpaid, reissueStatements("ord_1", now(unpaid), "r"));
    expect(unpaid.count("fulfilment_jobs")).toBe(0);

    const refunded = await harness();
    await paidAndFulfilled(refunded);
    await refunded.hook(refunded.refundEvent());
    exec(refunded, resendStatements("ord_1", now(refunded), "r"));
    exec(refunded, reissueStatements("ord_1", now(refunded), "r2"));
    expect(refunded.count("fulfilment_jobs", "job_type='operator_resend'")).toBe(0);
    expect(refunded.one("SELECT revoked_reason FROM download_tokens").revoked_reason).toBe("full_refund");

    const draft = await harness({ release: "draft" });
    await draft.verify();
    exec(draft, resendStatements("ord_1", now(draft), "r"));
    expect(draft.count("fulfilment_jobs")).toBe(0);
  });

  it("requeue puts a failed job back with the same idempotency key (no duplicate inside the provider's window); an epoch bump is explicit", async () => {
    const h = await harness();
    await h.verify();
    h.mail.script.push("rejected");
    await h.runOutbox();
    expect(h.one("SELECT status FROM fulfilment_jobs").status).toBe("failed");
    const job = h.one("SELECT id FROM fulfilment_jobs").id as string;
    h.sqlite.prepare(REQUEUE_FAILED_JOB).run(job, now(h), 0);
    expect(h.one("SELECT status, attempts, last_error_code, idempotency_epoch FROM fulfilment_jobs")).toEqual({ status: "pending", attempts: 0, last_error_code: null, idempotency_epoch: 0 });
    await h.runOutbox();
    expect(h.mail.calls.at(-1)!.idempotencyKey).toBe("order_confirmation:ord_1:0");
    expect(h.one("SELECT status FROM fulfilment_jobs").status).toBe("sent");

    // Only a failed job can be requeued.
    expect(Number(h.sqlite.prepare(REQUEUE_FAILED_JOB).run(job, now(h), 1).changes)).toBe(0);
  });

  it("requeue does not revive a job for a refunded order", async () => {
    const h = await harness();
    await h.verify();
    h.mail.script.push("rejected");
    await h.runOutbox();
    h.sqlite.prepare("UPDATE orders SET status='refunded'").run();
    const job = h.one("SELECT id FROM fulfilment_jobs").id as string;
    expect(Number(h.sqlite.prepare(REQUEUE_FAILED_JOB).run(job, now(h), 0).changes)).toBe(0);
  });
});

describe("Resend provider request (no network: fetch is faked)", () => {
  const mail = (over = {}) => ({
    to: "buyer@example.test", from: "orders@mail.phixl.online", replyTo: "support@example.test", subject: "S", html: "<p>h</p>", text: "t",
    attachments: [{ filename: "a.pdf", contentBase64: "QUJD" }], idempotencyKey: "order_confirmation:ord_1:0", ...over,
  });
  const capture = (response: Response) => {
    const seen: { url: string; init: RequestInit }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return response;
    }) as unknown as typeof fetch;
    return { seen, provider: new ResendProvider("re_test_key_0123456789", fetchFn) };
  };

  it("posts to /emails with the idempotency key, the Bearer key, reply_to and base64 attachments, and returns the message id", async () => {
    const { seen, provider } = capture(new Response(JSON.stringify({ id: "re_msg_1" }), { status: 200 }));
    expect(await provider.sendConfirmation(mail())).toEqual({ messageId: "re_msg_1" });
    expect(seen[0].url).toBe("https://api.resend.com/emails");
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("order_confirmation:ord_1:0");
    expect(headers.Authorization).toBe("Bearer re_test_key_0123456789");
    const body = JSON.parse(seen[0].init.body as string);
    expect(body).toMatchObject({ from: "PHIXL <orders@mail.phixl.online>", to: ["buyer@example.test"], reply_to: "support@example.test", attachments: [{ filename: "a.pdf", content: "QUJD" }] });
  });

  it("omits the attachments field when there are none", async () => {
    const { seen, provider } = capture(new Response(JSON.stringify({ id: "x" }), { status: 200 }));
    await provider.sendConfirmation(mail({ attachments: [] }));
    expect(JSON.parse(seen[0].init.body as string)).not.toHaveProperty("attachments");
  });

  it("a Resend error becomes a classified EmailDeliveryError that never carries the key or the address", async () => {
    const { provider } = capture(new Response(JSON.stringify({ name: "validation_error", message: "bad address buyer@example.test with re_test_key_0123456789" }), { status: 422 }));
    const err = (await provider.sendConfirmation(mail()).catch((e) => e)) as EmailDeliveryError;
    expect(err).toBeInstanceOf(EmailDeliveryError);
    expect(err.detail?.kind).toBe("invalid_payload");
    expect(err.message).not.toContain("buyer@example.test");
    expect(err.message).not.toContain("re_test_key_0123456789");
  });

  it("a network failure is classified as retryable, not as our bug", async () => {
    const provider = new ResendProvider("re_test_key_0123456789", (async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
    }) as unknown as typeof fetch);
    const err = (await provider.sendConfirmation(mail()).catch((e) => e)) as EmailDeliveryError;
    expect(err.detail?.kind).toBe("network");
  });
});

describe("fixtures are harmless", () => {
  it("test assets are small, labelled fixtures and not real planner content", () => {
    for (const a of SSC_FIXTURE_ASSETS) expect(a.sizeBytes).toBeLessThan(4096);
  });
});
