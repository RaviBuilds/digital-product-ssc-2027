import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyEmailFailure, backoffSeconds } from "../src/fulfilment";
import { EmailDeliveryError } from "../src/email";
import { SSC_FIXTURE_ASSETS } from "./helpers/sqliteD1";
import { API, BUYER_EMAIL, PAY, REF, RZ_ORDER, TOKEN_SECRET, evt, harness, paidAndFulfilled, whPayment, type Harness } from "./helpers/fulfilmentHarness";

afterEach(() => vi.restoreAllMocks());

const jobs = (h: Harness) => h.rows("SELECT * FROM fulfilment_jobs");
const tokens = (h: Harness) => h.rows("SELECT * FROM download_tokens");
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the harness argument keeps call sites uniform
const statusToken = async (_h: Harness) => (await import("../src/orders")).deriveStatusToken("unit-test-secret-not-a-real-credential", "ord_1");

// ------------------------------------------------------------------------------------------------
// 1. Payment confirmation creates exactly one fulfilment job, atomically, on every path
// ------------------------------------------------------------------------------------------------

describe("payment confirmation enqueues exactly one fulfilment job", () => {
  it("checkout verification: order paid, payment captured and ONE job, nothing else yet", async () => {
    const h = await harness();
    expect((await h.verify()).status).toBe(200);
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("paid");
    expect(h.one("SELECT status FROM payments WHERE razorpay_payment_id=?", PAY).status).toBe("captured");
    expect(jobs(h)).toHaveLength(1);
    expect(jobs(h)[0]).toMatchObject({ order_id: "ord_1", job_type: "order_confirmation", job_key: "order_confirmation:ord_1", status: "pending", attempts: 0 });
    // The verify path alone neither issues a token nor sends an email.
    expect(tokens(h)).toHaveLength(0);
    expect(h.mail.calls).toHaveLength(0);
  });

  it("signed webhook capture: one job, and the webhook is acknowledged without sending email", async () => {
    const h = await harness();
    const res = await h.hook(h.capturedEvent());
    expect(res.status).toBe(200);
    expect(jobs(h)).toHaveLength(1);
    expect(h.mail.calls).toHaveLength(0);
    expect(tokens(h)).toHaveLength(0);
  });

  it("reconciliation: one job", async () => {
    const h = await harness();
    h.advance(600);
    const { reconcilePendingOrders } = await import("../src/reconcile");
    const s = await reconcilePendingOrders({ db: h.db, now: new Date(h.clock.now), razorpay: h.razorpay, keySecret: "razorpay_secret_for_unit_tests_only" });
    expect(s.paid).toBe(1);
    expect(jobs(h)).toHaveLength(1);
  });

  it("duplicate verification does not create a second job or call the gateway again", async () => {
    const h = await harness();
    await h.verify();
    const fetches = h.g.fetches;
    for (let i = 0; i < 3; i++) expect((await h.verify()).status).toBe(200);
    expect(jobs(h)).toHaveLength(1);
    expect(h.g.fetches).toBe(fetches);
  });

  it("duplicate webhook (same event id) and a second event for the same payment create no second job", async () => {
    const h = await harness();
    await h.hook(h.capturedEvent(), { eventId: "evt_same" });
    const dup = await h.hook(h.capturedEvent(), { eventId: "evt_same" });
    expect(await dup.json()).toMatchObject({ duplicate: true });
    await h.hook(evt("order.paid", { payment: whPayment(), order: { entity: { id: RZ_ORDER, entity: "order", amount: 9900, amount_paid: 9900, amount_due: 0, currency: "INR", receipt: REF, status: "paid" } } }));
    expect(jobs(h)).toHaveLength(1);
  });

  it("concurrent browser verification and webhook confirm once and create one job", async () => {
    const h = await harness();
    const [a, b, c] = await Promise.all([h.verify(), h.hook(h.capturedEvent()), h.verify()]);
    expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
    expect(jobs(h)).toHaveLength(1);
    expect(h.count("payments", "status='captured'")).toBe(1);
  });

  it("the paid transition and the job insert are one transaction: if the job cannot be written, the order is not paid", async () => {
    const h = await harness();
    h.sqlite.exec("DROP TABLE fulfilment_jobs");
    const res = await h.verify();
    expect(res.status).toBe(500);
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).not.toBe("paid");
    expect(h.one("SELECT status FROM payments WHERE razorpay_payment_id=?", PAY).status).not.toBe("captured");
  });

  it("an order pinned to a DRAFT release is paid but never queued for delivery", async () => {
    const h = await harness({ release: "draft" });
    expect((await h.verify()).status).toBe(200);
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("paid");
    expect(jobs(h)).toHaveLength(0);
    expect((await h.runOutbox()).claimed).toBe(0);
    expect(h.mail.calls).toHaveLength(0);
    expect(tokens(h)).toHaveLength(0);
  });

  it("an order with no release pin (legacy) is paid but gets no job", async () => {
    const h = await harness({ seedOrder: false });
    await h.seedOrder({ releaseId: null });
    await h.verify();
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("paid");
    expect(jobs(h)).toHaveLength(0);
  });
});

// ------------------------------------------------------------------------------------------------
// 2. Outbox processing: token, email, idempotency, retries
// ------------------------------------------------------------------------------------------------

describe("outbox processing", () => {
  it("one job -> one download token and one email carrying all three assets", async () => {
    const h = await harness();
    const { summary } = await paidAndFulfilled(h);
    expect(summary).toMatchObject({ claimed: 1, sent: 1 });
    expect(tokens(h)).toHaveLength(1);
    expect(h.mail.calls).toHaveLength(1);
    const m = h.mail.calls[0];
    expect(m.attachments.map((a) => a.filename)).toEqual(SSC_FIXTURE_ASSETS.map((a) => a.fileName));
    expect(jobs(h)[0]).toMatchObject({ status: "sent", provider_message_id: "msg_1", attachment_mode: "all", last_error_code: null });
    expect(tokens(h)[0]).toMatchObject({ order_id: "ord_1", product_id: "prod_ssc_2027", release_id: h.releaseFor(), download_count: 0, max_downloads: 10 });
  });

  it("running the processor again, or the scheduled handler, never sends a second email or token", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    for (let i = 0; i < 3; i++) expect((await h.runOutbox()).claimed).toBe(0);
    await h.worker.scheduled({} as ScheduledController, h.env);
    expect(h.mail.calls).toHaveLength(1);
    expect(tokens(h)).toHaveLength(1);
  });

  it("two processors racing claim the job once", async () => {
    const h = await harness();
    await h.verify();
    const [a, b] = await Promise.all([h.runOutbox(), h.runOutbox()]);
    expect(a.claimed + b.claimed).toBe(1);
    expect(h.mail.calls).toHaveLength(1);
    expect(tokens(h)).toHaveLength(1);
  });

  it("stores only hashes: no plaintext download or status token appears anywhere in D1", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const st = await statusToken(h);
    const cells = h.allCellValues();
    expect(cells.some((c) => c.includes(token))).toBe(false);
    expect(cells.some((c) => c.includes(st))).toBe(false);
    expect(tokens(h)[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens(h)[0].token_hash).not.toBe(token);
  });

  it("email provider unavailable: the order stays paid, download access exists, the job retries with backoff and then succeeds", async () => {
    const h = await harness();
    await h.verify();
    h.mail.script.push("down", "down");
    expect(await h.runOutbox()).toMatchObject({ claimed: 1, retry: 1 });
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("paid");
    expect(tokens(h)).toHaveLength(1); // access does not wait for the email
    let job = jobs(h)[0];
    expect(job).toMatchObject({ status: "retry", attempts: 1, last_error_code: "email_provider_server_error" });
    expect(Date.parse(job.next_attempt_at as string) - h.clock.now).toBe(backoffSeconds(1, 60, 3600) * 1000);

    // Not due yet: nothing happens.
    expect((await h.runOutbox()).claimed).toBe(0);
    h.advance(61);
    expect(await h.runOutbox()).toMatchObject({ claimed: 1, retry: 1 });
    job = jobs(h)[0];
    expect(job.attempts).toBe(2);
    expect(Date.parse(job.next_attempt_at as string) - h.clock.now).toBe(120_000); // doubled

    h.advance(121);
    expect(await h.runOutbox()).toMatchObject({ sent: 1 });
    expect(jobs(h)[0]).toMatchObject({ status: "sent", attempts: 3, last_error_code: null });
    expect(h.mail.delivered.size).toBe(1);
    expect(tokens(h)).toHaveLength(1);
  });

  it("ambiguous provider timeout: the retry reuses the idempotency key so the provider delivers once", async () => {
    const h = await harness();
    await h.verify();
    h.mail.script.push("timeout_after_accept"); // provider accepted, we never saw the reply
    expect(await h.runOutbox()).toMatchObject({ retry: 1 });
    expect(jobs(h)[0].last_error_code).toBe("email_timeout");
    h.advance(61);
    expect(await h.runOutbox()).toMatchObject({ sent: 1 });
    expect(h.mail.calls).toHaveLength(2);
    expect(h.mail.calls[0].idempotencyKey).toBe(h.mail.calls[1].idempotencyKey);
    expect(h.mail.calls[0].idempotencyKey).toBe(`order_confirmation:ord_1:0`);
    expect(h.mail.delivered.size).toBe(1); // exactly one real email
    expect(tokens(h)).toHaveLength(1);
  });

  it("gives up after the maximum attempts: job failed, order still paid, downloads still work", async () => {
    const h = await harness({ env: { FULFILMENT_MAX_ATTEMPTS: "3" } });
    await h.verify();
    h.mail.script.push("down", "down", "down");
    for (let i = 0; i < 3; i++) {
      await h.runOutbox();
      h.advance(3601);
    }
    expect(jobs(h)[0]).toMatchObject({ status: "failed", attempts: 3, last_error_code: "email_provider_server_error" });
    expect((await h.runOutbox()).claimed).toBe(0);
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("paid");
    const tok = (await h.status(REF, await statusToken(h)).then((r) => r.json())) as { stage: string; email: { status: string }; downloads: { url: string }[] };
    expect(tok).toMatchObject({ stage: "fulfilment_ready", email: { status: "failed" } });
    expect((await h.download(/download\/([0-9a-f]{64})\//.exec(tok.downloads[0].url)![1], "a4")).status).toBe(200);
  });

  it("a worker that died mid-attempt is recovered when its lease expires", async () => {
    const h = await harness();
    await h.verify();
    // Simulate a crash: the job is claimed ('processing') but never settled.
    const claimed = await h.db.prepare("UPDATE fulfilment_jobs SET status='processing', attempts=1, locked_until=?, lock_owner='dead' WHERE status='pending' RETURNING id").bind(new Date(h.clock.now + 120_000).toISOString()).all();
    expect(claimed.results).toHaveLength(1);
    expect((await h.runOutbox()).claimed).toBe(0);
    h.advance(121);
    expect(await h.runOutbox()).toMatchObject({ sent: 1 });
    expect(h.mail.delivered.size).toBe(1);
  });

  it("permanent provider rejection fails the job immediately; configuration errors are retried", async () => {
    const h = await harness();
    await h.verify();
    h.mail.script.push("rejected");
    expect(await h.runOutbox()).toMatchObject({ failed: 1 });
    expect(jobs(h)[0].last_error_code).toBe("email_invalid_payload");

    const h2 = await harness();
    await h2.verify();
    h2.mail.script.push("bad_key");
    expect(await h2.runOutbox()).toMatchObject({ retry: 1 });
    expect(jobs(h2)[0].last_error_code).toBe("email_config_invalid_api_key");
  });

  it("classifies provider failures", () => {
    const mk = (kind: string, providerName: string | null = null) =>
      new EmailDeliveryError("x", { kind: kind as never, status: null, providerName, providerMessage: null, requestId: null, errorName: null, cause: null });
    expect(classifyEmailFailure(mk("timeout"))).toEqual({ kind: "retry", code: "email_timeout" });
    expect(classifyEmailFailure(mk("network"))).toEqual({ kind: "retry", code: "email_network" });
    expect(classifyEmailFailure(mk("provider_rate_limited"))).toEqual({ kind: "retry", code: "email_provider_rate_limited" });
    expect(classifyEmailFailure(mk("provider_rejected", "concurrent_idempotent_requests"))).toEqual({ kind: "retry", code: "email_concurrent_request" });
    expect(classifyEmailFailure(mk("provider_rejected", "invalid_idempotent_request"))).toEqual({ kind: "failed", code: "email_idempotency_conflict" });
    expect(classifyEmailFailure(mk("invalid_payload"))).toEqual({ kind: "failed", code: "email_invalid_payload" });
    expect(classifyEmailFailure(new Error("boom"))).toEqual({ kind: "retry", code: "email_unexpected" });
  });

  it("a missing R2 object delays fulfilment (no token, no email) until the file is uploaded", async () => {
    const h = await harness();
    await h.verify();
    const key = SSC_FIXTURE_ASSETS[2].r2Key;
    const bytes = h.r2.objects.get(key)!;
    h.r2.objects.delete(key);
    expect(await h.runOutbox()).toMatchObject({ retry: 1 });
    expect(jobs(h)[0].last_error_code).toBe("asset_missing");
    expect(tokens(h)).toHaveLength(0);
    expect(h.mail.calls).toHaveLength(0);
    h.r2.objects.set(key, bytes);
    h.advance(61);
    expect(await h.runOutbox()).toMatchObject({ sent: 1 });
  });

  it("an R2 object whose size differs from the recorded size is not delivered", async () => {
    const h = await harness();
    await h.verify();
    h.r2.objects.set(SSC_FIXTURE_ASSETS[0].r2Key, new Uint8Array(10));
    expect(await h.runOutbox()).toMatchObject({ retry: 1 });
    expect(jobs(h)[0].last_error_code).toBe("asset_size_mismatch");
    expect(h.mail.calls).toHaveLength(0);
  });

  it("a draft release cannot be fulfilled even if a job somehow exists", async () => {
    const h = await harness({ release: "draft" });
    await h.verify();
    h.sqlite.exec(`INSERT INTO fulfilment_jobs (id, order_id, job_type, job_key, status, next_attempt_at, created_at, updated_at)
                   VALUES ('job_x','ord_1','order_confirmation','order_confirmation:ord_1','pending','2030-01-01T00:00:00.000Z','2030-01-01T00:00:00.000Z','2030-01-01T00:00:00.000Z')`);
    expect(await h.runOutbox()).toMatchObject({ failed: 1 });
    expect(jobs(h)[0].last_error_code).toBe("ineligible_release_not_deliverable");
    expect(h.mail.calls).toHaveLength(0);
    expect(tokens(h)).toHaveLength(0);
  });

  it("a release-version mismatch between the order and its pinned release is rejected", async () => {
    const h = await harness({ seedOrder: false });
    await h.seedOrder({ version: "v9.9" }); // pinned to the v1.1 release row but claims v9.9
    h.markPaid();
    expect(jobs(h)).toHaveLength(0); // the enqueue statement itself refuses the mismatch
    h.sqlite.exec(`INSERT INTO fulfilment_jobs (id, order_id, job_type, job_key, status, next_attempt_at, created_at, updated_at)
                   VALUES ('job_x','ord_1','order_confirmation','order_confirmation:ord_1','pending','2030-01-01T00:00:00.000Z','2030-01-01T00:00:00.000Z','2030-01-01T00:00:00.000Z')`);
    expect(await h.runOutbox()).toMatchObject({ failed: 1 });
    expect(jobs(h)[0].last_error_code).toBe("ineligible_release_version_mismatch");
    expect(h.mail.calls).toHaveLength(0);
  });

  it("without DOWNLOAD_TOKEN_SECRET nothing is issued and the scheduled run does not crash", async () => {
    const h = await harness({ env: { DOWNLOAD_TOKEN_SECRET: "" } });
    await h.verify();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(h.worker.scheduled({} as ScheduledController, h.env)).resolves.toBeUndefined();
    expect(h.mail.calls).toHaveLength(0);
    expect(tokens(h)).toHaveLength(0);
  });

  it("the scheduled handler runs reconciliation and fulfilment independently", async () => {
    const h = await harness();
    await h.verify();
    await h.worker.scheduled({} as ScheduledController, h.env);
    expect(h.mail.delivered.size).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------------
// 3. Refunds
// ------------------------------------------------------------------------------------------------

describe("refunds", () => {
  it("full refund before processing cancels the purchase job: no token, no purchase email (only the refund email)", async () => {
    const h = await harness();
    await h.verify();
    expect((await h.hook(h.refundEvent())).status).toBe(200);
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("refunded");
    expect(jobs(h)[0]).toMatchObject({ job_type: "order_confirmation", status: "cancelled", last_error_code: "order_refunded" });
    // The only job left to run is the refund confirmation: no download links, no attachments.
    expect((await h.runOutbox()).claimed).toBe(1);
    expect(h.mail.calls).toHaveLength(1);
    expect(h.mail.calls[0]).toMatchObject({ attachments: [] });
    expect(h.mail.calls[0].subject).toContain("Refund Processed");
    expect(tokens(h)).toHaveLength(0);
  });

  it("full refund after delivery revokes the token: existing links stop working and new downloads are denied", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    expect((await h.download(token, "a4")).status).toBe(200);
    await h.hook(h.refundEvent());
    expect(tokens(h)[0]).toMatchObject({ revoked_reason: "full_refund" });
    expect(tokens(h)[0].revoked_at).not.toBeNull();
    const res = await h.download(token, "a4");
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("download_revoked");
    const st = (await (await h.status(REF, await statusToken(h))).json()) as Record<string, unknown>;
    expect(st).toMatchObject({ stage: "refunded", terminal: true });
    expect(st).not.toHaveProperty("downloads");
  });

  it("a refund that lands while the job is running stops the email (second eligibility check)", async () => {
    const h = await harness();
    await h.verify();
    h.r2.state.onGet = () => {
      // The attachment is being read. The refund commits right now, before the send.
      h.refund();
      h.r2.state.onGet = null;
    };
    expect(await h.runOutbox()).toMatchObject({ claimed: 1, cancelled: 1, sent: 0 });
    expect(h.mail.calls).toHaveLength(0);
  });

  it("a failed job is cancelled by a later full refund", async () => {
    const h = await harness();
    await h.verify();
    h.mail.script.push("rejected");
    await h.runOutbox();
    expect(jobs(h)[0].status).toBe("failed");
    await h.hook(h.refundEvent());
    expect(jobs(h)[0].status).toBe("cancelled");
  });

  it("partial refund keeps the order paid, the token and the downloads (policy: only a full refund revokes)", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    await h.hook(h.refundEvent(3000, "rfnd_Part1"));
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("paid");
    expect(h.one("SELECT status FROM payments WHERE razorpay_payment_id=?", PAY).status).toBe("partially_refunded");
    expect(tokens(h)[0].revoked_at).toBeNull();
    expect(jobs(h)[0].status).toBe("sent");
    for (const a of SSC_FIXTURE_ASSETS) expect((await h.download(token, a.slug)).status).toBe(200);
  });

  it("a replayed full-refund event changes nothing further", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    await h.hook(h.refundEvent(), { eventId: "evt_r" });
    const before = JSON.stringify([tokens(h), jobs(h)]);
    await h.hook(h.refundEvent(), { eventId: "evt_r2" });
    expect(JSON.stringify([tokens(h), jobs(h)])).toBe(before);
  });
});

// ------------------------------------------------------------------------------------------------
// 4. Downloads
// ------------------------------------------------------------------------------------------------

describe("GET /v1/download/:token/:assetSlug", () => {
  it("serves all three assets from private R2 with safe headers and the exact bytes", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    for (const a of SSC_FIXTURE_ASSETS) {
      const res = await h.download(token, a.slug);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe(a.contentType === "text/html" ? "text/html; charset=utf-8" : a.contentType);
      expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="${a.fileName}"; filename*=UTF-8''${a.fileName}`);
      expect(res.headers.get("Content-Length")).toBe(String(a.sizeBytes));
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(res.headers.get("Content-Security-Policy")).toContain("sandbox");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(h.r2.objects.get(a.r2Key));
      // No storage key anywhere in the response.
      for (const [, v] of res.headers) expect(v).not.toContain("products/");
    }
    expect(tokens(h)[0].download_count).toBe(3);
  });

  it("the HTML companion downloads as an .html attachment with text/html", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    const res = await h.download(token, "html");
    expect(res.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="[^"]+\.html"/);
    expect((await res.text()).startsWith("<!doctype html>")).toBe(true);
  });

  it("the link from the email works end to end", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    const urls = [...h.mail.calls[0].text.matchAll(/https:\/\/api\.phixl\.online\/v1\/download\/[0-9a-f]{64}\/[a-z0-9-]+/g)].map((m) => m[0]);
    expect(urls).toHaveLength(3);
    for (const u of urls) expect((await h.req(u.slice(API.length))).status).toBe(200);
  });

  it("rejects invalid, malformed and unknown tokens with one answer and no database detail", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    for (const bad of ["x", "A".repeat(64), "0".repeat(64), "g".repeat(64), "0".repeat(63)]) {
      const res = await h.download(bad, "a4");
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("download_not_found");
    }
    expect(tokens(h)[0].download_count).toBe(0);
  });

  it("an expired token is refused", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    h.advance(72 * 3600 + 1);
    const res = await h.download(token, "a4");
    expect(res.status).toBe(410);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("download_expired");
  });

  it("enforces the download allowance (DOWNLOAD_MAX_COUNT) exactly, per asset", async () => {
    const h = await harness({ env: { DOWNLOAD_MAX_COUNT: "2" } });
    const { token } = await paidAndFulfilled(h);
    expect((await h.download(token, "a4")).status).toBe(200);
    expect((await h.download(token, "a4")).status).toBe(200);
    const res = await h.download(token, "a4");
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("download_limit_reached");
    expect(tokens(h)[0].download_count).toBe(2);
  });

  it("exhausting one asset leaves the full allowance on the other assets (independent counters)", async () => {
    const h = await harness({ env: { DOWNLOAD_MAX_COUNT: "2" } });
    const { token } = await paidAndFulfilled(h);
    for (let i = 0; i < 2; i++) expect((await h.download(token, "a4")).status).toBe(200);
    expect((await h.download(token, "a4")).status).toBe(429);
    for (const slug of ["phone", "a4"].slice(0, 1)) {
      expect((await h.download(token, slug)).status).toBe(200);
      expect((await h.download(token, slug)).status).toBe(200);
      expect((await h.download(token, slug)).status).toBe(429);
    }
    const counts = h.sqlite.prepare("SELECT asset_slug, download_count FROM download_asset_counts ORDER BY asset_slug").all() as { asset_slug: string; download_count: number }[];
    expect(counts).toEqual([{ asset_slug: "a4", download_count: 2 }, { asset_slug: "phone", download_count: 2 }]);
    expect(tokens(h)[0].download_count).toBe(4); // derived total
  });

  it("concurrent downloads cannot exceed the per-asset allowance", async () => {
    const h = await harness({ env: { DOWNLOAD_MAX_COUNT: "3" } });
    const { token } = await paidAndFulfilled(h);
    const res = await Promise.all(Array.from({ length: 8 }, () => h.download(token, "a4")));
    expect(res.filter((r) => r.status === 200)).toHaveLength(3);
    expect(tokens(h)[0].download_count).toBe(3);
  });

  it("a token on a pending or unpaid order cannot download", async () => {
    for (const status of ["pending", "created", "failed"]) {
      const h = await harness();
      const tok = "ab".repeat(32);
      h.sqlite.prepare("UPDATE orders SET status = ? WHERE id='ord_1'").run(status);
      const { hashDownloadToken } = await import("../src/downloadTokens");
      h.sqlite
        .prepare("INSERT INTO download_tokens (id, order_id, product_id, release_id, token_hash, expires_at, max_downloads) VALUES ('t1','ord_1','prod_ssc_2027',?,?,'2031-01-01T00:00:00.000Z',10)")
        .run(h.releaseFor(), await hashDownloadToken(TOKEN_SECRET, tok));
      const res = await h.download(tok, "a4");
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("download_not_available");
      expect(h.r2.state.gets).toHaveLength(0); // R2 was never touched
    }
  });

  it("cross-order and cross-product access is impossible: a token only opens its own order's release manifest", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    // A second product with its own release and a differently named asset.
    h.sqlite.prepare("UPDATE products SET current_release='v1.0' WHERE id='prod_other'").run();
    h.seedRelease(h.sqlite, { productId: "prod_other", version: "v1.0", assets: [{ slug: "guide", label: "Guide", fileName: "guide.pdf", contentType: "application/pdf", r2Key: "products/other/v1.0/guide.pdf", sortOrder: 0, sizeBytes: 100 }] });
    h.r2.objects.set("products/other/v1.0/guide.pdf", new Uint8Array(100));
    const res = await h.download(token, "guide");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("asset_not_found");
    // The other order's own token cannot open the SSC files either.
    await h.seedOrder({ id: "ord_2", ref: "PHX-BBBBBBBBBBBBBBBBBBBB", rz: "order_Two", payId: "pay_Two", productId: "prod_other", slug: "other-product" });
    h.markPaid("ord_2", "order_Two", "pay_Two");
    await h.runOutbox();
    const other = /\/v1\/download\/([0-9a-f]{64})\//.exec(h.mail.calls.at(-1)!.text)![1];
    expect(other).not.toBe(token);
    expect((await h.download(other, "guide")).status).toBe(200);
    expect((await h.download(other, "a4")).status).toBe(404);
  });

  it("an unknown asset slug is refused and the allowance is untouched", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    for (const slug of ["nope", "A4", "a4.pdf", "..", "a4%2F..%2Fx"]) expect([404]).toContain((await h.download(token, slug)).status);
    expect(tokens(h)[0].download_count).toBe(0);
  });

  it("a missing R2 object returns 503 without consuming the allowance or leaking the key", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    h.r2.objects.delete(SSC_FIXTURE_ASSETS[0].r2Key);
    const res = await h.download(token, "a4");
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("products/");
    expect(tokens(h)[0].download_count).toBe(0);
  });

  it("an R2 failure returns 503, not a crash", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    h.r2.state.throwOnGet = true;
    expect((await h.download(token, "a4")).status).toBe(503);
  });

  it("a refund that lands after the checks but before the allowance is consumed stops the stream", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    h.r2.state.onGet = () => {
      h.refund();
      h.r2.state.onGet = null;
    };
    const res = await h.download(token, "a4");
    expect(res.status).toBe(403);
    expect(tokens(h)[0].download_count).toBe(0);
  });

  it("the last allowance goes to exactly one of two requests that both passed the pre-checks", async () => {
    const h = await harness({ env: { DOWNLOAD_MAX_COUNT: "1" } });
    const { token } = await paidAndFulfilled(h);
    // Request A has read the token (1 of 1 left). Before it spends the allowance, request B takes it.
    h.r2.state.onGet = () => {
      h.sqlite.prepare("INSERT INTO download_asset_counts (token_id, asset_slug, download_count) SELECT id, 'a4', 1 FROM download_tokens").run();
      h.r2.state.onGet = null;
    };
    const res = await h.download(token, "a4");
    expect(res.status).toBe(403);
    expect(tokens(h)[0].download_count).toBe(1); // never 2
  });

  it("the order being refunded or un-paid in the gap stops the download at the allowance step", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    h.r2.state.onGet = () => {
      // Only the payment row changes (the order row still says paid): the SQL itself must notice.
      h.sqlite.prepare("UPDATE payments SET status = 'refunded'").run();
      h.r2.state.onGet = null;
    };
    // The pre-check already ran, so only the conditional UPDATE can stop this.
    const res = await h.download(token, "a4");
    expect(res.status).toBe(403);
    expect(tokens(h)[0].download_count).toBe(0);
  });

  it("a revocation (reissue or refund) landing in the gap stops the download at the allowance step", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    h.r2.state.onGet = () => {
      h.sqlite.prepare("UPDATE download_tokens SET revoked_at = '2030-01-01T10:00:00.000Z', revoked_reason = 'reissued'").run();
      h.r2.state.onGet = null;
    };
    expect((await h.download(token, "a4")).status).toBe(403);
    expect(tokens(h)[0].download_count).toBe(0);
  });

  it("a refunded payment row denies the download even while the order row still says paid (webhook ordering)", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    h.sqlite.prepare("UPDATE payments SET status = 'refunded'").run();
    const res = await h.download(token, "a4");
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("download_revoked");
    expect(h.r2.state.gets.length).toBeGreaterThan(0); // reads at fulfilment time only
    expect(h.r2.state.gets.filter((k) => k === SSC_FIXTURE_ASSETS[0].r2Key)).toHaveLength(1); // not read again for this download
  });

  it("a token whose release or product binding differs from the order is refused", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    const older = h.seedRelease(h.sqlite, { productId: "prod_ssc_2027", version: "v0.9", assets: [{ ...SSC_FIXTURE_ASSETS[0], r2Key: "products/ssc-2027/v0.9/a.pdf" }], current: false });
    h.sqlite.prepare("UPDATE download_tokens SET release_id = ?").run(older);
    expect((await h.download(token, "a4")).status).toBe(403);
  });

  it("only GET is routed", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    expect((await h.req(`/v1/download/${token}/a4`, { method: "POST" })).status).toBe(404);
  });

  it("rate limits the endpoint per client", async () => {
    const h = await harness();
    const { token } = await paidAndFulfilled(h);
    let last = 200;
    for (let i = 0; i < 305; i++) last = (await h.download("0".repeat(64), "a4", { ip: "198.51.100.7" })).status;
    expect(last).toBe(429);
    expect((await h.download(token, "a4", { ip: "198.51.100.8" })).status).toBe(200);
  });
});

// ------------------------------------------------------------------------------------------------
// 5. Order status endpoint
// ------------------------------------------------------------------------------------------------

describe("GET /v1/orders/:reference/status", () => {
  it("the order reference alone never authorises: no token, wrong token, another order's token and an expired token are all the same 404", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    const good = await statusToken(h);
    await h.seedOrder({ id: "ord_2", ref: "PHX-BBBBBBBBBBBBBBBBBBBB", rz: "order_Two", payId: "pay_Two" });
    const other = await statusToken(h).then(async () => (await import("../src/orders")).deriveStatusToken("unit-test-secret-not-a-real-credential", "ord_2"));
    const bodies: string[] = [];
    for (const tok of [null, "0".repeat(64), "short", other, good.replace(/.$/, (c) => (c === "a" ? "b" : "a"))]) {
      const res = await h.status(REF, tok);
      expect(res.status).toBe(404);
      bodies.push(await res.text());
    }
    expect(new Set(bodies).size).toBe(1);
    h.advance(25 * 3600); // token expired
    expect((await h.status(REF, good)).status).toBe(404);
    // An unknown reference answers identically.
    expect((await h.status("PHX-ZZZZZZZZZZZZZZZZZZZZ", good)).status).toBe(404);
  });

  it("walks the stages: payment pending -> verified -> ready, with all three download links", async () => {
    const h = await harness();
    const tok = await statusToken(h);
    expect(await (await h.status(REF, tok)).json()).toMatchObject({ stage: "payment_pending", terminal: false });

    await h.verify();
    expect(await (await h.status(REF, tok)).json()).toMatchObject({ stage: "payment_verified", terminal: false, email: { status: "queued" } });

    await h.runOutbox();
    const body = (await (await h.status(REF, tok)).json()) as { stage: string; terminal: boolean; downloads: { slug: string; url: string; label: string }[]; email: { status: string }; downloadsExpireAt: string };
    expect(body).toMatchObject({ stage: "fulfilment_ready", terminal: true, email: { status: "sent" }, productName: "SSC 2027 Marathi Study Planner" });
    expect(body.downloads.map((d) => d.slug)).toEqual(["a4", "phone", "html"]);
    for (const d of body.downloads) expect(d.url).toMatch(new RegExp(`^${API}/v1/download/[0-9a-f]{64}/${d.slug}$`));
    expect(body.downloadsExpireAt).toBe(new Date(h.clock.now + 72 * 3600_000).toISOString());
    // The URLs in the response work.
    expect((await h.req(body.downloads[2].url.slice(API.length))).status).toBe(200);
  });

  it("never exposes internal ids, secrets, R2 keys or provider payloads (the buyer's own email and phone are returned to a token holder only)", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    const res = await h.status(REF, await statusToken(h));
    const text = await res.text();
    for (const forbidden of ["ord_", "prod_", "rel_", "asset_", "pay_", "order_U4", "products/", "rzp_", TOKEN_SECRET, "razorpay_secret", "msg_", "job_", "provider", "signature"]) {
      expect(text).not.toContain(forbidden);
    }
    expect(JSON.parse(text)).toMatchObject({ customerEmail: BUYER_EMAIL, amountPaise: 9900, currency: "INR", release: "v1.1" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    // A wrong token learns nothing about the order, not even that the email exists.
    const wrong = await (await h.status(REF, "0".repeat(64))).text();
    expect(wrong).not.toContain(BUYER_EMAIL);
  });

  it("polling many times never creates a second email or token, and the first poll can start the outbox without waiting for the scheduler", async () => {
    const h = await harness();
    const tok = await statusToken(h);
    await h.verify();
    const bg = h.execCtx();
    for (let i = 0; i < 6; i++) await h.status(REF, tok, { execCtx: bg.ctx });
    await bg.settle();
    expect(h.mail.delivered.size).toBe(1);
    expect(h.mail.calls).toHaveLength(1);
    expect(tokens(h)).toHaveLength(1);
    expect(await (await h.status(REF, tok)).json()).toMatchObject({ stage: "fulfilment_ready" });
  });

  it("reports email retrying while downloads are already available", async () => {
    const h = await harness();
    await h.verify();
    h.mail.script.push("down");
    await h.runOutbox();
    expect(await (await h.status(REF, await statusToken(h))).json()).toMatchObject({ stage: "fulfilment_ready", email: { status: "retrying" } });
  });

  it("reports processing while a file is missing and delayed once the job has failed", async () => {
    const h = await harness({ env: { FULFILMENT_MAX_ATTEMPTS: "1" } });
    const tok = await statusToken(h);
    await h.verify();
    h.r2.objects.delete(SSC_FIXTURE_ASSETS[0].r2Key);
    await h.runOutbox();
    expect(await (await h.status(REF, tok)).json()).toMatchObject({ stage: "fulfilment_delayed", terminal: true, supportEmail: "s@example.test" });
  });

  it("a paid order on a draft release shows 'unavailable' and never offers downloads", async () => {
    const h = await harness({ release: "draft" });
    await h.verify();
    const body = (await (await h.status(REF, await statusToken(h))).json()) as Record<string, unknown>;
    expect(body).toMatchObject({ stage: "fulfilment_unavailable", terminal: true });
    expect(body).not.toHaveProperty("downloads");
  });

  it("shows a failed payment attempt as payment_failed", async () => {
    const h = await harness();
    h.g.payment = { ...h.g.payment, status: "failed", captured: false, error_code: "BAD_REQUEST_ERROR" };
    await h.verify();
    expect(await (await h.status(REF, await statusToken(h))).json()).toMatchObject({ stage: "payment_failed", terminal: true });
  });

  it("rate limits polling per client", async () => {
    const h = await harness();
    const tok = await statusToken(h);
    let last = 200;
    for (let i = 0; i < 245; i++) last = (await h.status(REF, tok, { ip: "198.51.100.9" })).status;
    expect(last).toBe(429);
  });
});

// ------------------------------------------------------------------------------------------------
// 6. Email content
// ------------------------------------------------------------------------------------------------

describe("confirmation email", () => {
  it("contains branding, product, order reference, amount, date, every asset name, secure links, support email and opening instructions", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    const m = h.mail.calls[0];
    expect(m).toMatchObject({ to: BUYER_EMAIL, from: "orders@mail.phixl.online", replyTo: "write2ravi14@gmail.com" });
    for (const body of [m.html, m.text]) {
      expect(body).toContain("PHIXL");
      expect(body).toContain("SSC 2027 Marathi Study Planner");
      expect(body).toContain(REF);
      expect(body).toContain("₹99");
      expect(body).toMatch(/1 जानेवारी,? 2030/);
      for (const a of SSC_FIXTURE_ASSETS) {
        expect(body).toContain(a.label);
        expect(body).toContain(a.fileName);
        expect(body).toMatch(new RegExp(`${API}/v1/download/[0-9a-f]{64}/${a.slug}`));
      }
      expect(body).toContain("s@example.test");
      expect(body).toMatch(/PDF reader/);
      expect(body).toMatch(/browser/);
      expect(body).toContain("नमस्कार! तुमचा PHIXL Digital Store मधील प्लॅनर तयार आहे.");
      expect(body).toContain("Order Reference");
      expect(body).not.toMatch(/OTP|verification code/i);
      expect(body).not.toContain("products/"); // no storage key
    }
    expect(m.subject).toBe("तुमची PHIXL खरेदी यशस्वी झाली — Download Links");
    expect(m.html).toContain('lang="mr"');
  });

  it("attaches all three files when they fit", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    expect(h.mail.calls[0].attachments).toHaveLength(3);
    expect(Buffer.from(h.mail.calls[0].attachments[0].contentBase64, "base64")).toEqual(Buffer.from(h.r2.objects.get(SSC_FIXTURE_ASSETS[0].r2Key)!));
  });

  it("when all three do not fit, the two highest-priority files are attached and the HTML companion stays a secure link", async () => {
    // Raw cap sized so the two PDFs (2048 + 3072) fit but the third file (1024) does not.
    const h = await harness({ env: { EMAIL_MAX_ATTACHMENT_BYTES: String(2048 + 3072) } });
    await paidAndFulfilled(h);
    const m = h.mail.calls[0];
    expect(m.attachments.map((a) => a.filename)).toEqual(["ssc-2027-planner-a4.pdf", "ssc-2027-planner-phone.pdf"]);
    expect(jobs(h)[0].attachment_mode).toBe("partial");
    expect(m.text).toMatch(/attach केलेल्या नाहीत/);
    expect(m.text).toMatch(/Searchable HTML companion[^\n]*खालील Download link वापरा/);
    expect(m.text).toMatch(new RegExp(`${API}/v1/download/[0-9a-f]{64}/html`));
    // The HTML is still downloadable.
    expect((await h.download(h.tokenFromEmail(), "html")).status).toBe(200);
  });

  it("falls back to links only when nothing fits", async () => {
    const h = await harness({ env: { EMAIL_MAX_ATTACHMENT_BYTES: "100" } });
    await paidAndFulfilled(h);
    expect(h.mail.calls[0].attachments).toHaveLength(0);
    expect(jobs(h)[0].attachment_mode).toBe("links_only");
    for (const a of SSC_FIXTURE_ASSETS) expect(h.mail.calls[0].text).toContain(a.fileName);
  });

  it("is data driven: a product with one asset, and one with two, get exactly their own files", async () => {
    const h = await harness({ seedOrder: false });
    await h.seedOrder();
    for (const [n, assets] of [
      [1, [{ slug: "guide", label: "Guide", fileName: "guide.pdf", contentType: "application/pdf", r2Key: "p/o/1/guide.pdf", sortOrder: 0, sizeBytes: 300 }]],
      [2, [
        { slug: "one", label: "One", fileName: "one.pdf", contentType: "application/pdf", r2Key: "p/o/2/one.pdf", sortOrder: 0, sizeBytes: 300 },
        { slug: "two", label: "Two", fileName: "two.html", contentType: "text/html", r2Key: "p/o/2/two.html", sortOrder: 1, sizeBytes: 200 },
      ]],
    ] as const) {
      h.sqlite.prepare("UPDATE products SET current_release = ? WHERE id='prod_other'").run(`v${n}`);
      h.seedRelease(h.sqlite, { productId: "prod_other", version: `v${n}`, assets: [...assets], current: n === 1 });
      for (const a of assets) h.r2.objects.set(a.r2Key, new Uint8Array(a.sizeBytes));
      await h.seedOrder({ id: `ord_o${n}`, ref: `PHX-${String(n).repeat(20)}`, rz: `order_o${n}`, payId: `pay_o${n}`, productId: "prod_other", slug: "other-product", version: `v${n}`, releaseId: `rel_prod_other_v${n}` });
      h.markPaid(`ord_o${n}`, `order_o${n}`, `pay_o${n}`);
      await h.runOutbox();
      const m = h.mail.calls.at(-1)!;
      expect(m.attachments.map((a) => a.filename)).toEqual(assets.map((a) => a.fileName));
      expect(m.text).not.toContain("ssc-2027");
      // Product with no support/sender config falls back to the platform sender.
      expect(m.from).toBe("orders@mail.phixl.online");
    }
  });
});

// ------------------------------------------------------------------------------------------------
// 7. Logging
// ------------------------------------------------------------------------------------------------

describe("logs", () => {
  it("never contain the customer email, a download or status token, a secret or an R2 key", async () => {
    const spies = (["log", "warn", "error", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const h = await harness();
    const stTok = await statusToken(h);
    h.mail.script.push("down", "timeout_after_accept");
    await h.verify();
    await h.status(REF, stTok);
    await h.runOutbox();
    h.advance(61);
    await h.runOutbox();
    h.advance(121);
    await h.runOutbox();
    const dl = h.tokenFromEmail(0);
    await h.download(dl, "a4");
    await h.download("f".repeat(64), "a4");
    await h.hook(h.refundEvent());
    await h.download(dl, "a4");
    const logged = spies.flatMap((s) => s.mock.calls.flat().map(String)).join("\n");
    expect(logged.length).toBeGreaterThan(0);
    for (const secret of [BUYER_EMAIL, dl, stTok, TOKEN_SECRET, "razorpay_secret", "products/", "unit-test-secret"]) expect(logged).not.toContain(secret);
  });
});
