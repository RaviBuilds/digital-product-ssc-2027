import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createWorker, type Env } from "../src/index";
import {
  captureStatements,
  checkoutSignatureValid,
  failureStatements,
  refundStatements,
  evaluateGatewayCapture,
  type GatewayOrder,
  type GatewayPayment,
  type LocalOrder,
} from "../src/paymentCore";
import { reconcilePendingOrders } from "../src/reconcile";
import { RazorpayError, type RazorpayClient } from "../src/razorpay";
import { createTestDb, seedSscProduct } from "./helpers/sqliteD1";

// The reference contains the DIGIT zero ("70YY"). The letter-O look-alike is used below to prove the comparison is exact.
const REF = "PHX-R1HD35DZZSFDEBB70YYT";
const REF_WITH_LETTER_O = "PHX-R1HD35DZZSFDEBB7OYYT";
const RZ_ORDER = "order_U4ojKb5zU0JZuf";
const PAY = "pay_U4opHO2JxDjbuk";
const KEY_ID = "rzp_test_UnitTestKey123";
const KEY_SECRET = "razorpay_secret_for_unit_tests_only";
const WEBHOOK_SECRET = "webhook_secret_different_from_key_secret";
const OTP_SECRET = "unit-test-secret-not-a-real-credential";
const NOW = "2030-01-01T10:00:00.000Z";
const BUYER_EMAIL = "buyer.private@example.com";
const BUYER_PHONE = "+919876543210";

const sign = (secret: string, message: string | Uint8Array) => createHmac("sha256", secret).update(message).digest("hex");
const checkoutSig = (order = RZ_ORDER, pay = PAY, secret = KEY_SECRET) => sign(secret, `${order}|${pay}`);

const gwPayment = (over: Partial<GatewayPayment> = {}): GatewayPayment => ({
  id: PAY,
  order_id: RZ_ORDER,
  amount: 9900,
  currency: "INR",
  status: "captured",
  captured: true,
  method: "card",
  amount_refunded: 0,
  error_code: null,
  error_description: null,
  created_at: 1_893_492_000, // 2030-01-01T10:00:00Z
  ...over,
});
const gwOrder = (over: Partial<GatewayOrder> = {}): GatewayOrder => ({
  id: RZ_ORDER,
  amount: 9900,
  amount_paid: 9900,
  amount_due: 0,
  currency: "INR",
  receipt: REF,
  status: "paid",
  ...over,
});

function fakeGateway() {
  const g = { payment: gwPayment(), order: gwOrder(), error: null as RazorpayError | null, fetches: 0 };
  const client: RazorpayClient = {
    async createOrder() {
      throw new Error("not used");
    },
    async findOrderByReceipt() {
      throw new Error("not used");
    },
    async fetchPayment() {
      g.fetches++;
      if (g.error) throw g.error;
      return structuredClone(g.payment);
    },
    async fetchOrder() {
      if (g.error) throw g.error;
      return structuredClone(g.order);
    },
  };
  return { g, client };
}

type Sqlite = ReturnType<typeof createTestDb>["sqlite"];

function seedOrder(
  sqlite: Sqlite,
  o: { id?: string; ref?: string; rz?: string; payId?: string | null; status?: string; sig?: string | null; payStatus?: string; updatedAt?: string } = {},
) {
  const id = o.id ?? "ord_1";
  sqlite
    .prepare(
      `INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency, status,
                           razorpay_order_id, source_origin, idempotency_key, consent_accepted_at, consent_policy_version, created_at, updated_at)
       VALUES (?, ?, 'prod_ssc_2027', 'ssc-2027', 'v1.1', ?, 9900, 'INR', ?, ?, 'http://localhost:3000', ?, '2030-01-01T08:59:00.000Z', 'terms-refund-v1',
               '2030-01-01T09:00:00.000Z', ?)`,
    )
    .run(id, o.ref ?? REF, BUYER_EMAIL, o.status ?? "pending", o.rz ?? RZ_ORDER, `key_${id}_0123456789abcdef`, o.updatedAt ?? "2030-01-01T09:00:00.000Z");
  if (o.payId !== null) {
    sqlite
      .prepare(
        `INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency, signature_verified, callback_signature, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 9900, 'INR', 0, ?, '2030-01-01T09:01:00.000Z', '2030-01-01T09:01:00.000Z')`,
      )
      .run(`pay_row_${id}`, id, o.payId ?? PAY, o.rz ?? RZ_ORDER, o.payStatus ?? "callback_received", o.sig === undefined ? checkoutSig() : o.sig);
  }
}

function setup(opts: { mode?: string; keyId?: string; webhookSecret?: string | undefined; seed?: boolean } = {}) {
  const t = createTestDb();
  seedSscProduct(t.sqlite);
  if (opts.seed !== false) seedOrder(t.sqlite);
  const gw = fakeGateway();
  const clock = { now: Date.parse(NOW) };
  const worker = createWorker({ now: () => new Date(clock.now), razorpay: gw.client });
  const baseEnv = {
    ENVIRONMENT: "development",
    DB: t.db,
    OTP_HASH_SECRET: OTP_SECRET,
    RAZORPAY_MODE: opts.mode ?? "test",
    RAZORPAY_KEY_ID: opts.keyId ?? KEY_ID,
    RAZORPAY_KEY_SECRET: KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: "webhookSecret" in opts ? opts.webhookSecret : WEBHOOK_SECRET,
  };
  const env = baseEnv as unknown as Env;
  const withDb = (db: D1Database) => ({ ...baseEnv, DB: db }) as unknown as Env;

  const verify = (body: Record<string, unknown>, ip = "203.0.113.9") =>
    worker.fetch(
      new Request("https://api.phixl.online/v1/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": ip },
        body: JSON.stringify(body),
      }),
      env,
    );
  const goodVerify = (over: Record<string, unknown> = {}) =>
    verify({ orderReference: REF, razorpayPaymentId: PAY, razorpaySignature: checkoutSig(), ...over });

  let n = 0;
  const hook = (
    body: unknown,
    o: { secret?: string; eventId?: string | null; signature?: string | null; raw?: string; environment?: Env } = {},
  ) => {
    const raw = o.raw ?? (typeof body === "string" ? body : JSON.stringify(body));
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (o.eventId !== null) headers["X-Razorpay-Event-Id"] = o.eventId ?? `evt_${++n}`;
    if (o.signature !== null) headers["X-Razorpay-Signature"] = o.signature ?? sign(o.secret ?? WEBHOOK_SECRET, raw);
    return worker.fetch(new Request("https://api.phixl.online/v1/webhooks/razorpay", { method: "POST", headers, body: raw }), o.environment ?? env);
  };

  const rows = (sql: string, ...p: unknown[]) => t.sqlite.prepare(sql).all(...(p as never[])) as Record<string, unknown>[];
  const one = (sql: string, ...p: unknown[]) => rows(sql, ...p)[0];
  const order = (id = "ord_1") => one("SELECT * FROM orders WHERE id = ?", id);
  const payment = (id = PAY) => one("SELECT * FROM payments WHERE razorpay_payment_id = ?", id);
  const count = (table: string) => Number(one(`SELECT count(*) AS c FROM ${table}`).c);
  const noFulfilment = () => {
    expect(count("download_tokens")).toBe(0);
    expect(Number(one("SELECT count(*) AS c FROM email_delivery_logs WHERE kind IN ('order_confirmation', 'reissue')").c)).toBe(0);
  };
  return { ...t, gw, clock, worker, env, withDb, verify, goodVerify, hook, rows, one, order, payment, count, noFulfilment };
}

const evt = (event: string, payload: Record<string, unknown>, createdAt = 1_893_492_006) => ({
  entity: "event",
  account_id: "acc_TEST",
  event,
  contains: Object.keys(payload),
  payload,
  created_at: createdAt,
});
// Webhook payment entities include customer contact data, exactly like Razorpay's. It must never be stored.
const whPayment = (over: Record<string, unknown> = {}) => ({
  entity: {
    id: PAY,
    entity: "payment",
    amount: 9900,
    currency: "INR",
    status: "captured",
    order_id: RZ_ORDER,
    method: "card",
    amount_refunded: 0,
    refund_status: null,
    captured: true,
    email: BUYER_EMAIL,
    contact: BUYER_PHONE,
    error_code: null,
    error_description: null,
    created_at: 1_893_492_000,
    ...over,
  },
});
const whOrder = (over: Record<string, unknown> = {}) => ({
  entity: { id: RZ_ORDER, entity: "order", amount: 9900, amount_paid: 9900, amount_due: 0, currency: "INR", receipt: REF, status: "paid", ...over },
});
const whRefund = (over: Record<string, unknown> = {}) => ({
  entity: { id: "rfnd_Full1", entity: "refund", amount: 9900, currency: "INR", payment_id: PAY, status: "processed", ...over },
});
const captured = () => evt("payment.captured", { payment: whPayment() });

afterEach(() => vi.restoreAllMocks());

// ------------------------------------------------------------------------------------------------ core rules

describe("checkout signature (pure)", () => {
  it("accepts the HMAC of stored_order_id|payment_id and nothing else", async () => {
    expect(await checkoutSignatureValid(KEY_SECRET, RZ_ORDER, PAY, checkoutSig())).toBe(true);
    expect(await checkoutSignatureValid(KEY_SECRET, RZ_ORDER, PAY, checkoutSig().replace(/^./, (c) => (c === "a" ? "b" : "a")))).toBe(false);
    expect(await checkoutSignatureValid(KEY_SECRET, "order_Other", PAY, checkoutSig())).toBe(false);
    expect(await checkoutSignatureValid(KEY_SECRET, RZ_ORDER, "pay_Other", checkoutSig())).toBe(false);
    expect(await checkoutSignatureValid("another_secret", RZ_ORDER, PAY, checkoutSig())).toBe(false);
  });
  it("rejects empty, short, non-hex, odd-length and upper-case signatures without comparing", async () => {
    for (const bad of ["", "abc", "z".repeat(64), "a".repeat(63), "a".repeat(66), checkoutSig().toUpperCase()]) {
      expect(await checkoutSignatureValid(KEY_SECRET, RZ_ORDER, PAY, bad)).toBe(false);
    }
  });
});

describe("evaluateGatewayCapture (pure)", () => {
  const local: LocalOrder = { id: "ord_1", order_reference: REF, amount_paise: 9900, currency: "INR", razorpay_order_id: RZ_ORDER, status: "pending" };
  const run = (p: Partial<GatewayPayment> = {}, o: Partial<GatewayOrder> = {}, expected = PAY) =>
    evaluateGatewayCapture(local, expected, gwPayment(p), gwOrder(o), NOW);

  it("passes only when everything lines up, and takes captured_at from the gateway", () => {
    const r = run();
    expect(r).toEqual({ ok: true, capturedAt: "2030-01-01T10:00:00.000Z", method: "card" });
  });
  it.each([
    ["payment id differs from the expected one", { id: "pay_Other" }, {}, "payment_id_mismatch"],
    ["payment is for a different Razorpay order", { order_id: "order_Different" }, {}, "order_mismatch"],
    ["gateway order id differs", {}, { id: "order_Different" }, "order_mismatch"],
    ["receipt differs", {}, { receipt: "PHX-OTHER" }, "receipt_mismatch"],
    ["receipt uses the letter O instead of the digit 0", {}, { receipt: REF_WITH_LETTER_O }, "receipt_mismatch"],
    ["receipt differs only in case", {}, { receipt: REF.toLowerCase() }, "receipt_mismatch"],
    ["payment amount differs", { amount: 9800 }, {}, "amount_mismatch"],
    ["order amount differs", {}, { amount: 9800 }, "amount_mismatch"],
    ["payment currency differs", { currency: "USD" }, {}, "currency_mismatch"],
    ["order currency differs", {}, { currency: "USD" }, "currency_mismatch"],
    ["payment is fully refunded", { status: "refunded", amount_refunded: 9900 }, {}, "payment_refunded"],
    ["refund amount covers the payment", { amount_refunded: 9900 }, {}, "payment_refunded"],
    ["payment failed", { status: "failed", captured: false }, {}, "payment_failed"],
    ["payment is only authorized", { status: "authorized", captured: false }, {}, "payment_not_captured"],
    ["status is captured but the flag is false", { captured: false }, {}, "payment_not_captured"],
    ["order not paid", {}, { status: "attempted" }, "order_not_paid"],
    ["order amount_paid differs", {}, { amount_paid: 5000 }, "order_not_paid"],
    ["order amount_due is not zero", {}, { amount_due: 100 }, "order_not_paid"],
  ] as const)("rejects when %s", (_name, p, o, code) => {
    const r = run(p, o);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe(code);
  });
  it("a partial refund does not by itself reject a captured payment", () => {
    expect(run({ amount_refunded: 5000 }).ok).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------ POST /v1/payments/verify

describe("POST /v1/payments/verify", () => {
  it("confirms capture with Razorpay, then moves payment and order to their confirmed states", async () => {
    const s = setup();
    const before = s.order();
    const res = await s.goodVerify();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ orderReference: REF, status: "paid", paymentStatus: "captured" });

    expect(s.payment()).toMatchObject({
      status: "captured",
      signature_verified: 1,
      method: "card",
      captured_at: "2030-01-01T10:00:00.000Z", // from the gateway, not the server clock
      confirmed_via: "checkout_verify",
      order_id: "ord_1",
    });
    const after = s.order();
    expect(after).toMatchObject({ status: "paid", paid_at: NOW }); // paid_at is the server clock
    // Original purchase, amount and consent fields are untouched.
    for (const col of ["order_reference", "product_id", "product_slug", "release_version", "customer_email", "amount_paise", "currency", "razorpay_order_id", "source_origin", "idempotency_key", "consent_accepted_at", "consent_policy_version", "created_at"]) {
      expect(after[col]).toEqual(before[col]);
    }
    expect(s.count("payments")).toBe(1);
    s.noFulfilment();
  });

  it("is idempotent: a repeat changes nothing and does not call the gateway again", async () => {
    const s = setup();
    await s.goodVerify();
    s.clock.now += 60_000;
    const fetchesAfterFirst = s.gw.g.fetches;
    const snapshot = { order: s.order(), payment: s.payment() };
    const res = await s.goodVerify();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "paid" });
    expect(s.gw.g.fetches).toBe(fetchesAfterFirst);
    expect(s.order()).toEqual(snapshot.order);
    expect(s.payment()).toEqual(snapshot.payment);
    expect(s.count("payments")).toBe(1);
    s.noFulfilment();
  });

  it("makes exactly one transition when two verifications run at once", async () => {
    const s = setup();
    const [a, b] = await Promise.all([s.goodVerify(), s.goodVerify()]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(s.count("payments")).toBe(1);
    expect(s.order()).toMatchObject({ status: "paid", paid_at: NOW });
    expect(s.payment()).toMatchObject({ status: "captured", signature_verified: 1 });
    s.noFulfilment();
  });

  it("rejects a missing signature and never calls the gateway", async () => {
    const s = setup();
    const res = await s.verify({ orderReference: REF, razorpayPaymentId: PAY });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_request");
    expect(s.gw.g.fetches).toBe(0);
    expect(s.order().status).toBe("pending");
  });

  it.each([["not hex", "z".repeat(64)], ["too short", "ab12"], ["upper case", checkoutSig().toUpperCase()], ["empty", ""]])(
    "rejects a malformed signature (%s)",
    async (_n, bad) => {
      const s = setup();
      const res = await s.goodVerify({ razorpaySignature: bad });
      expect(res.status).toBe(400);
      expect(s.gw.g.fetches).toBe(0);
      expect(s.order().status).toBe("pending");
    },
  );

  it("rejects a well-formed but wrong signature and changes nothing", async () => {
    const s = setup();
    const res = await s.goodVerify({ razorpaySignature: "0".repeat(64) });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("signature_invalid");
    expect(s.gw.g.fetches).toBe(0);
    expect(s.order()).toMatchObject({ status: "pending", paid_at: null });
    expect(s.payment()).toMatchObject({ status: "callback_received", signature_verified: 0 });
  });

  it("does not trust the browser's order id: a signature over another order id is invalid", async () => {
    const s = setup();
    const res = await s.goodVerify({ razorpaySignature: checkoutSig("order_Attacker") });
    expect(res.status).toBe(400);
    expect(s.gw.g.fetches).toBe(0);
  });

  it("rejects a browser order id that differs from the stored one, even with a signature valid for that other id", async () => {
    const s = setup();
    const res = await s.goodVerify({ razorpayOrderId: "order_Attacker", razorpaySignature: checkoutSig("order_Attacker") });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("payment_mismatch");
    expect(s.gw.g.fetches).toBe(0);
    expect(s.order().status).toBe("pending");
  });

  it("accepts a matching browser order id as a consistency check only", async () => {
    const s = setup();
    expect((await s.goodVerify({ razorpayOrderId: RZ_ORDER })).status).toBe(200);
  });

  it("rejects a wrong payment id: the signature does not cover it", async () => {
    const s = setup();
    const res = await s.goodVerify({ razorpayPaymentId: "pay_WrongOne" });
    expect(res.status).toBe(400);
    expect(s.gw.g.fetches).toBe(0);
  });

  it("rejects when the gateway returns a different payment than the one signed", async () => {
    const s = setup();
    s.gw.g.payment = gwPayment({ id: "pay_Someone" });
    const res = await s.goodVerify();
    expect(res.status).toBe(409);
    expect(s.order().status).toBe("pending");
    expect(s.payment()).toMatchObject({ status: "callback_received" });
  });

  it("rejects a payment id that is already linked to another order", async () => {
    const s = setup();
    seedOrder(s.sqlite, { id: "ord_2", ref: "PHX-22222222222222222222", rz: "order_Second", payId: "pay_Taken" });
    const res = await s.goodVerify({ razorpayPaymentId: "pay_Taken", razorpaySignature: checkoutSig(RZ_ORDER, "pay_Taken") });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("payment_conflict");
    expect(s.gw.g.fetches).toBe(0);
    expect(s.order("ord_1").status).toBe("pending");
    expect(s.order("ord_2").status).toBe("pending");
    expect(s.one("SELECT order_id FROM payments WHERE razorpay_payment_id = 'pay_Taken'").order_id).toBe("ord_2");
  });

  it("returns 404 for an unknown local order", async () => {
    const s = setup();
    const res = await s.goodVerify({ orderReference: "PHX-ZZZZZZZZZZZZZZZZZZZZ" });
    expect(res.status).toBe(404);
    expect(s.gw.g.fetches).toBe(0);
  });

  it("rejects an order that is already paid by a different payment", async () => {
    const s = setup();
    await s.goodVerify();
    const res = await s.goodVerify({ razorpayPaymentId: "pay_Second", razorpaySignature: checkoutSig(RZ_ORDER, "pay_Second") });
    expect(res.status).toBe(409);
    expect(s.count("payments")).toBe(1);
  });

  it("does not treat an authorized-but-uncaptured payment as paid, even with a valid signature", async () => {
    const s = setup();
    s.gw.g.payment = gwPayment({ status: "authorized", captured: false });
    s.gw.g.order = gwOrder({ status: "attempted", amount_paid: 0, amount_due: 9900 });
    const res = await s.goodVerify();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ orderReference: REF, status: "pending", paymentStatus: "authorized" });
    expect(s.order()).toMatchObject({ status: "pending", paid_at: null });
    expect(s.payment()).toMatchObject({ status: "authorized", signature_verified: 1, captured_at: null });
  });

  it("records a failed payment without failing or paying the order", async () => {
    const s = setup();
    s.gw.g.payment = gwPayment({ status: "failed", captured: false, error_code: "BAD_REQUEST_ERROR", error_description: "Payment failed" });
    const res = await s.goodVerify();
    expect(res.status).toBe(402);
    expect(s.payment()).toMatchObject({ status: "failed", error_code: "BAD_REQUEST_ERROR" });
    expect(s.order()).toMatchObject({ status: "pending", paid_at: null });
  });

  it.each([
    ["amount mismatch", { amount: 100 }, {}],
    ["currency mismatch", { currency: "USD" }, {}],
    ["different Razorpay order id on the payment", { order_id: "order_Different" }, {}],
    ["receipt mismatch", {}, { receipt: "PHX-NOT-THIS-ORDER" }],
    ["receipt with the letter O instead of the digit 0", {}, { receipt: REF_WITH_LETTER_O }],
    ["fully refunded", { status: "refunded", amount_refunded: 9900 }, {}],
    ["order not fully paid", {}, { amount_due: 9900, amount_paid: 0, status: "created" }],
  ] as [string, Partial<GatewayPayment>, Partial<GatewayOrder>][])("rejects %s and changes nothing", async (_n, p, o) => {
    const s = setup();
    s.gw.g.payment = gwPayment(p);
    s.gw.g.order = gwOrder(o);
    const res = await s.goodVerify();
    expect(res.status).toBe(409);
    expect(s.order()).toMatchObject({ status: "pending", paid_at: null });
    expect(s.payment()).toMatchObject({ status: "callback_received" });
    s.noFulfilment();
  });

  it("keeps the order pending and answers retryably when Razorpay times out, then completes on retry", async () => {
    const s = setup();
    s.gw.g.error = new RazorpayError("timeout");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await s.goodVerify();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(((await res.json()) as { error: { details: { retryable: boolean } } }).error.details.retryable).toBe(true);
    expect(s.order()).toMatchObject({ status: "pending", paid_at: null });
    // The signature was valid, so that fact is kept for the retry.
    expect(s.payment()).toMatchObject({ status: "callback_received", signature_verified: 1 });

    s.gw.g.error = null;
    expect((await s.goodVerify()).status).toBe(200);
    expect(s.order().status).toBe("paid");
  });

  it("treats a Razorpay 5xx as retryable and a 4xx as not retryable, never as paid", async () => {
    const s = setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    s.gw.g.error = new RazorpayError("api", 502);
    expect((await s.goodVerify()).status).toBe(503);
    s.gw.g.error = new RazorpayError("api", 400, "BAD_REQUEST_ERROR");
    const res = await s.goodVerify();
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { details: { retryable: boolean } } }).error.details.retryable).toBe(false);
    expect(s.order().status).toBe("pending");
  });

  it("refuses a refunded order", async () => {
    const s = setup();
    s.sqlite.prepare("UPDATE orders SET status = 'refunded'").run();
    expect((await s.goodVerify()).status).toBe(409);
    expect(s.gw.g.fetches).toBe(0);
  });

  it("refuses live mode and live keys before any gateway call", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const o of [{ mode: "live" }, { keyId: "rzp_live_abcdefghijkl" }]) {
      const s = setup(o);
      expect((await s.goodVerify()).status).toBe(500);
      expect(s.gw.g.fetches).toBe(0);
      expect(s.order().status).toBe("pending");
    }
  });

  it("never exposes or logs the signature, the key secret or payment credentials", async () => {
    const logs: string[] = [];
    for (const m of ["log", "warn", "error", "info"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.join(" ")));
    const s = setup();
    const bodies = [
      await (await s.goodVerify()).text(),
      await (await s.goodVerify({ razorpaySignature: "0".repeat(64) })).text(),
      await (await s.goodVerify({ orderReference: "PHX-ZZZZZZZZZZZZZZZZZZZZ" })).text(),
    ];
    s.gw.g.error = new RazorpayError("timeout");
    s.sqlite.prepare("UPDATE orders SET status='pending'").run();
    bodies.push(await (await s.goodVerify()).text());
    const everything = [...bodies, ...logs].join("\n");
    for (const secret of [KEY_SECRET, checkoutSig(), KEY_ID, WEBHOOK_SECRET, OTP_SECRET]) expect(everything).not.toContain(secret);
  });

  it("rate limits the endpoint per client", async () => {
    const s = setup();
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await s.goodVerify({ razorpaySignature: "0".repeat(64) })).status;
    expect(last).toBe(429);
  });
});

// ------------------------------------------------------------------------------------------------ webhook

describe("POST /v1/webhooks/razorpay: signature", () => {
  it("accepts a valid raw-body signature and applies payment.captured", async () => {
    const s = setup();
    const res = await s.hook(captured());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, status: "processed" });
    expect(s.order()).toMatchObject({ status: "paid", paid_at: NOW });
    expect(s.payment()).toMatchObject({
      status: "captured",
      confirmed_via: "webhook",
      signature_verified: 0, // the CHECKOUT signature was not part of this path
      captured_at: "2030-01-01T10:00:06.000Z",
      method: "card",
    });
    s.noFulfilment();
  });

  it("verifies the exact raw bytes: odd spacing is fine when signed, and is never re-serialised first", async () => {
    const s = setup();
    const raw = `{ "entity" : "event",\n  "event":"payment.captured",   "contains":["payment"],\n"payload":${JSON.stringify({ payment: whPayment() })}, "created_at": 1893492006 }  \n`;
    expect((await s.hook(null, { raw })).status).toBe(200);
    expect(s.order().status).toBe("paid");
  });

  it("rejects a body modified after signing and processes nothing", async () => {
    const s = setup();
    const raw = JSON.stringify(captured());
    const signature = sign(WEBHOOK_SECRET, raw);
    const res = await s.hook(null, { raw: raw + " ", signature });
    expect(res.status).toBe(401);
    expect(s.count("webhook_events")).toBe(0);
    expect(s.order().status).toBe("pending");
  });

  it("rejects a missing signature", async () => {
    const s = setup();
    expect((await s.hook(captured(), { signature: null })).status).toBe(400);
    expect(s.count("webhook_events")).toBe(0);
    expect(s.order().status).toBe("pending");
  });

  it("rejects an invalid or malformed signature before any processing", async () => {
    const s = setup();
    for (const signature of ["0".repeat(64), "nothex", "", sign(WEBHOOK_SECRET, "other body")]) {
      const res = await s.hook(captured(), { signature });
      expect([400, 401]).toContain(res.status);
    }
    expect(s.count("webhook_events")).toBe(0);
    expect(s.count("payments")).toBe(1);
    expect(s.order().status).toBe("pending");
  });

  it("does not accept a signature made with the API key secret", async () => {
    const s = setup();
    expect((await s.hook(captured(), { secret: KEY_SECRET })).status).toBe(401);
    expect(s.order().status).toBe("pending");
  });

  it("refuses to run without a webhook secret, or with the API key secret reused as the webhook secret", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const webhookSecret of [undefined, "", KEY_SECRET]) {
      const s = setup({ webhookSecret });
      const res = await s.hook(captured(), { secret: webhookSecret || KEY_SECRET });
      expect(res.status).toBe(500);
      expect(s.order().status).toBe("pending");
      expect(s.count("webhook_events")).toBe(0);
    }
  });

  it("refuses outside Test Mode", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = setup({ mode: "live" });
    expect((await s.hook(captured())).status).toBe(500);
    expect(s.order().status).toBe("pending");
  });

  it("requires an event id", async () => {
    const s = setup();
    expect((await s.hook(captured(), { eventId: null })).status).toBe(400);
    expect((await s.hook(captured(), { eventId: "bad id with spaces" })).status).toBe(400);
    expect(s.order().status).toBe("pending");
  });

  it("is not a CORS or Origin-gated route", async () => {
    const s = setup();
    expect((await s.hook(captured())).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("webhook: deduplication", () => {
  it("processes an event id once; a redelivery is acknowledged without a second transition", async () => {
    const s = setup();
    expect((await s.hook(captured(), { eventId: "evt_dup" })).status).toBe(200);
    s.sqlite.prepare("UPDATE orders SET paid_at = 'SENTINEL'").run();
    const again = await s.hook(captured(), { eventId: "evt_dup" });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ received: true, duplicate: true });
    expect(s.order().paid_at).toBe("SENTINEL");
    expect(s.count("webhook_events")).toBe(1);
    expect(s.count("payments")).toBe(1);
  });

  it("collapses concurrent duplicate deliveries into one transition", async () => {
    const s = setup();
    const results = await Promise.all([1, 2, 3, 4].map(() => s.hook(captured(), { eventId: "evt_race" })));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(s.count("webhook_events")).toBe(1);
    expect(s.count("payments")).toBe(1);
    expect(s.order()).toMatchObject({ status: "paid", paid_at: NOW });
    expect(s.one("SELECT status FROM webhook_events").status).toBe("processed");
  });

  it("stores no customer data: only the event id, type, body hash and status", async () => {
    const s = setup();
    await s.hook(evt("order.paid", { payment: whPayment(), order: whOrder() }));
    expect(s.one("SELECT * FROM webhook_events")).toMatchObject({ status: "processed", event_type: "order.paid", provider: "razorpay" });
    expect(String(s.one("SELECT payload_hash FROM webhook_events").payload_hash)).toMatch(/^[0-9a-f]{64}$/);
    const stored = s.allCellValues().join("\n");
    expect(stored).not.toContain(BUYER_PHONE);
    expect(stored).not.toContain(WEBHOOK_SECRET);
    // The buyer email exists once, on the order created by Phase 2B. The webhook added no copy of it.
    expect(s.rows("SELECT * FROM webhook_events").map((r) => JSON.stringify(r)).join("")).not.toContain(BUYER_EMAIL);
    expect(s.rows("SELECT * FROM payments").map((r) => JSON.stringify(r)).join("")).not.toContain(BUYER_EMAIL);
  });
});

describe("webhook: events and ordering", () => {
  it("order.paid after payment.captured is idempotent", async () => {
    const s = setup();
    await s.hook(captured());
    s.sqlite.prepare("UPDATE orders SET paid_at = 'FIRST'").run();
    const res = await s.hook(evt("order.paid", { payment: whPayment(), order: whOrder() }));
    expect(res.status).toBe(200);
    expect(s.order()).toMatchObject({ status: "paid", paid_at: "FIRST" });
    expect(s.count("payments")).toBe(1);
  });

  it("order.paid alone can settle the order, and must carry the matching receipt", async () => {
    const s = setup();
    const wrong = await s.hook(evt("order.paid", { payment: whPayment(), order: whOrder({ receipt: REF_WITH_LETTER_O }) }));
    expect(await wrong.json()).toEqual({ received: true, status: "ignored" });
    expect(s.order().status).toBe("pending");
    expect(s.one("SELECT error FROM webhook_events").error).toBe("order_mismatch");
    await s.hook(evt("order.paid", { payment: whPayment(), order: whOrder() }));
    expect(s.order().status).toBe("paid");
  });

  it("a later payment.failed never downgrades a captured payment", async () => {
    const s = setup();
    await s.hook(captured());
    const res = await s.hook(evt("payment.failed", { payment: whPayment({ status: "failed", captured: false, error_code: "BAD_REQUEST_ERROR" }) }));
    expect(await res.json()).toEqual({ received: true, status: "ignored" });
    expect(s.payment()).toMatchObject({ status: "captured", error_code: null });
    expect(s.order().status).toBe("paid");
  });

  it("payment.failed then payment.captured for the same payment is accepted (Razorpay documents this for UPI retries)", async () => {
    const s = setup();
    await s.hook(evt("payment.failed", { payment: whPayment({ status: "failed", captured: false, error_code: "BAD_REQUEST_ERROR", error_description: "Payment failed" }) }));
    expect(s.payment()).toMatchObject({ status: "failed", error_code: "BAD_REQUEST_ERROR" });
    expect(s.order().status).toBe("pending");
    await s.hook(captured());
    expect(s.payment()).toMatchObject({ status: "captured", error_code: null });
    expect(s.order().status).toBe("paid");
  });

  it("a failed event creates a failed payment row but does not pay or fail the order", async () => {
    const s = setup({ seed: true });
    await s.hook(evt("payment.failed", { payment: whPayment({ id: "pay_NewFail", status: "failed", captured: false }) }));
    expect(s.payment("pay_NewFail")).toMatchObject({ status: "failed", order_id: "ord_1" });
    expect(s.order().status).toBe("pending");
  });

  it("ignores a captured event whose amount, currency or order does not match, and records why", async () => {
    for (const over of [{ amount: 100 }, { currency: "USD" }]) {
      const s = setup();
      await s.hook(evt("payment.captured", { payment: whPayment(over) }));
      expect(s.order().status).toBe("pending");
      expect(s.one("SELECT status, error FROM webhook_events")).toMatchObject({ status: "ignored", error: "amount_or_currency_mismatch" });
    }
    const s = setup();
    await s.hook(evt("payment.captured", { payment: whPayment({ order_id: "order_Unknown" }) }));
    expect(s.one("SELECT error FROM webhook_events").error).toBe("unknown_order");
    expect(s.order().status).toBe("pending");
  });

  it("does not capture an authorized or not-captured payment", async () => {
    const s = setup();
    await s.hook(evt("payment.captured", { payment: whPayment({ status: "authorized", captured: false }) }));
    expect(s.order().status).toBe("pending");
    expect(s.payment().status).toBe("callback_received");
  });

  it("does not attach a payment id that belongs to another order", async () => {
    const s = setup();
    seedOrder(s.sqlite, { id: "ord_2", ref: "PHX-22222222222222222222", rz: "order_Second", payId: "pay_Taken" });
    await s.hook(evt("payment.captured", { payment: whPayment({ id: "pay_Taken" }) }));
    expect(s.one("SELECT error FROM webhook_events").error).toBe("payment_order_conflict");
    expect(s.order("ord_1").status).toBe("pending");
    expect(s.order("ord_2").status).toBe("pending");
  });

  it("does not capture a second payment for an order that already has one", async () => {
    const s = setup();
    await s.hook(captured());
    await s.hook(evt("payment.captured", { payment: whPayment({ id: "pay_Second" }) }));
    expect(s.one("SELECT error FROM webhook_events ORDER BY received_at DESC, rowid DESC").error).toBe("order_has_other_payment");
    expect(s.rows("SELECT status FROM payments WHERE razorpay_payment_id = 'pay_Second'")).toHaveLength(0);
  });

  it("acknowledges unsupported events after recording them", async () => {
    const s = setup();
    const res = await s.hook(evt("payment.authorized", { payment: whPayment({ status: "authorized", captured: false }) }));
    expect(res.status).toBe(200);
    expect(s.one("SELECT status, error FROM webhook_events")).toMatchObject({ status: "ignored", error: "unsupported_event" });
    expect(s.order().status).toBe("pending");
  });

  it("rejects a signed body that is not a valid event envelope", async () => {
    const s = setup();
    expect((await s.hook({ hello: "world" })).status).toBe(400);
    expect((await s.hook("not json at all")).status).toBe(400);
    expect(s.count("webhook_events")).toBe(0);
  });
});

describe("webhook: refunds", () => {
  it("a full refund marks the payment refunded and the order refunded, and replays do not double count", async () => {
    const s = setup();
    await s.hook(captured());
    const refund = evt("refund.processed", { refund: whRefund(), payment: whPayment({ status: "refunded", amount_refunded: 9900 }) });
    expect((await s.hook(refund)).status).toBe(200);
    expect((await s.hook(refund)).status).toBe(200); // new event id, same refund id
    expect(s.payment()).toMatchObject({ status: "refunded", amount_refunded_paise: 9900 });
    expect(s.order()).toMatchObject({ status: "refunded" });
    expect(s.order().refunded_at).not.toBeNull();
    expect(s.rows("SELECT * FROM refunds")).toHaveLength(1);
    expect(s.one("SELECT razorpay_refund_id, amount_paise FROM refunds")).toEqual({ razorpay_refund_id: "rfnd_Full1", amount_paise: 9900 });
  });

  it("a partial refund is not treated as a full refund", async () => {
    const s = setup();
    await s.hook(captured());
    await s.hook(evt("refund.processed", { refund: whRefund({ id: "rfnd_P1", amount: 4000 }), payment: whPayment({ amount_refunded: 4000 }) }));
    expect(s.payment()).toMatchObject({ status: "partially_refunded", amount_refunded_paise: 4000, refunded_at: null });
    expect(s.order()).toMatchObject({ status: "paid", refunded_at: null });
    // The remaining refunds add up to the full amount.
    await s.hook(evt("refund.processed", { refund: whRefund({ id: "rfnd_P2", amount: 5900 }), payment: whPayment() }));
    expect(s.payment()).toMatchObject({ status: "refunded", amount_refunded_paise: 9900 });
    expect(s.order().status).toBe("refunded");
  });

  it("a refund that arrives before the capture event is kept, and a stale capture cannot undo a full refund", async () => {
    const s = setup();
    await s.hook(evt("refund.processed", { refund: whRefund(), payment: whPayment() }));
    expect(s.order().status).toBe("refunded");
    const res = await s.hook(captured());
    expect(await res.json()).toEqual({ received: true, status: "ignored" });
    expect(s.order().status).toBe("refunded");
    expect(s.payment().status).toBe("refunded");
  });

  it("a partial refund before the capture event does not stop the order being paid afterwards", async () => {
    const s = setup({ seed: true });
    s.sqlite.prepare("DELETE FROM payments").run(); // refund event is the first thing we hear about this payment
    await s.hook(evt("refund.processed", { refund: whRefund({ amount: 1000 }), payment: whPayment() }));
    expect(s.payment()).toMatchObject({ status: "partially_refunded", amount_refunded_paise: 1000 });
    await s.hook(captured());
    expect(s.order().status).toBe("paid");
  });

  it("ignores refunds for unknown payments, wrong amounts or unprocessed status", async () => {
    const s = setup();
    await s.hook(evt("refund.processed", { refund: whRefund(), payment: whPayment({ order_id: "order_Unknown" }) }));
    await s.hook(evt("refund.processed", { refund: whRefund({ id: "rfnd_Big", amount: 999_999 }), payment: whPayment() }));
    await s.hook(evt("refund.processed", { refund: whRefund({ id: "rfnd_Pending", status: "created" }), payment: whPayment() }));
    expect(s.count("refunds")).toBe(0);
    expect(s.order().status).toBe("pending");
  });

  it("a verify call cannot reopen a refunded order", async () => {
    const s = setup();
    await s.hook(captured());
    await s.hook(evt("refund.processed", { refund: whRefund(), payment: whPayment() }));
    expect((await s.goodVerify()).status).toBe(409);
    expect(s.order().status).toBe("refunded");
  });
});

describe("webhook: durability", () => {
  const failingDb = (db: D1Database, where: "batch" | "event_insert") =>
    new Proxy(db as unknown as Record<string, unknown>, {
      get(target, prop) {
        if (where === "batch" && prop === "batch") return async () => { throw new Error("D1 unavailable"); };
        if (where === "event_insert" && prop === "prepare") {
          return (sql: string) => {
            if (/INSERT INTO webhook_events/.test(sql)) throw new Error("D1 unavailable");
            return (target.prepare as (s: string) => unknown)(sql);
          };
        }
        const v = target[prop as string];
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    }) as unknown as D1Database;

  it("does not acknowledge when the transition cannot be persisted, and the redelivery then succeeds", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = setup();
    const res = await s.hook(captured(), { eventId: "evt_retry", environment: s.withDb(failingDb(s.db, "batch")) });
    expect(res.status).toBe(500);
    expect(s.order()).toMatchObject({ status: "pending", paid_at: null });
    expect(s.one("SELECT status FROM webhook_events").status).toBe("failed");

    const retry = await s.hook(captured(), { eventId: "evt_retry" });
    expect(retry.status).toBe(200);
    expect(s.order().status).toBe("paid");
    expect(s.one("SELECT status FROM webhook_events").status).toBe("processed");
    expect(s.count("webhook_events")).toBe(1);
  });

  it("does not acknowledge when the event itself cannot be recorded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = setup();
    const res = await s.hook(captured(), { environment: s.withDb(failingDb(s.db, "event_insert")) });
    expect(res.status).toBe(500);
    expect(s.order().status).toBe("pending");
    expect(s.count("webhook_events")).toBe(0);
  });
});

// ------------------------------------------------------------------------------------------------ reconciliation

describe("reconciliation service", () => {
  const ctx = (s: ReturnType<typeof setup>) => ({ db: s.db, now: new Date(s.clock.now), razorpay: s.gw.client, keySecret: KEY_SECRET });

  it("settles a pending order whose payment Razorpay reports as captured", async () => {
    const s = setup();
    const summary = await reconcilePendingOrders(ctx(s));
    expect(summary).toMatchObject({ examined: 1, paid: 1, rejected: [] });
    expect(s.order()).toMatchObject({ status: "paid", paid_at: NOW });
    expect(s.payment()).toMatchObject({ status: "captured", signature_verified: 1, confirmed_via: "reconciliation" });
    s.noFulfilment();
    // A second run has nothing left to do.
    expect((await reconcilePendingOrders(ctx(s))).examined).toBe(0);
  });

  it("blocks the transition when the stored browser signature is invalid", async () => {
    const s = setup();
    s.sqlite.prepare("UPDATE payments SET callback_signature = ?").run("0".repeat(64));
    const summary = await reconcilePendingOrders(ctx(s));
    expect(summary.paid).toBe(0);
    expect(summary.rejected).toEqual([{ orderReference: REF, reason: "stored_signature_invalid" }]);
    expect(s.order().status).toBe("pending");
  });

  it("does not pay authorized, mismatched or refunded payments", async () => {
    for (const [p, o, expectPending] of [
      [{ status: "authorized", captured: false }, { status: "attempted", amount_paid: 0, amount_due: 9900 }, true],
      [{ amount: 100 }, {}, false],
      [{}, { receipt: REF_WITH_LETTER_O }, false],
      [{ status: "refunded", amount_refunded: 9900 }, {}, false],
    ] as [Partial<GatewayPayment>, Partial<GatewayOrder>, boolean][]) {
      const s = setup();
      s.gw.g.payment = gwPayment(p);
      s.gw.g.order = gwOrder(o);
      const summary = await reconcilePendingOrders(ctx(s));
      expect(summary.paid).toBe(0);
      if (expectPending) expect(summary.stillPending).toBe(1);
      else expect(summary.rejected).toHaveLength(1);
      expect(s.order().status).toBe("pending");
    }
  });

  it("keeps the order pending when Razorpay is unreachable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = setup();
    s.gw.g.error = new RazorpayError("timeout");
    expect(await reconcilePendingOrders(ctx(s))).toMatchObject({ examined: 1, paid: 0, gatewayErrors: 1 });
    expect(s.order().status).toBe("pending");
  });

  it("skips orders that are too new, honours the limit, and leaves unrelated orders alone", async () => {
    const s = setup();
    seedOrder(s.sqlite, { id: "ord_new", ref: "PHX-33333333333333333333", rz: "order_New", payId: "pay_New", updatedAt: "2030-01-01T09:59:30.000Z" });
    seedOrder(s.sqlite, { id: "ord_created", ref: "PHX-44444444444444444444", rz: "order_Created", payId: null, status: "created" });
    const summary = await reconcilePendingOrders(ctx(s));
    expect(summary.examined).toBe(1);
    expect(s.order("ord_new").status).toBe("pending");
    expect(s.order("ord_created").status).toBe("created");
    expect((await reconcilePendingOrders({ ...ctx(s), now: new Date(s.clock.now) }, { limit: 1, minAgeSeconds: 0 })).examined).toBe(1);
  });

  it("is only reachable from the Cron Trigger: there is no HTTP route for it", async () => {
    const s = setup();
    for (const [method, path] of [["POST", "/v1/reconcile"], ["GET", "/v1/reconcile"], ["POST", "/v1/admin/reconcile"], ["POST", "/v1/payments/reconcile"]]) {
      const res = await s.worker.fetch(new Request(`https://api.phixl.online${path}`, { method }), s.env);
      expect(res.status).toBe(404);
    }
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await s.worker.scheduled({} as ScheduledController, s.env);
    expect(s.order().status).toBe("paid");
  });

  it("the scheduled handler does nothing without Test Mode credentials", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = setup({ mode: "live" });
    await s.worker.scheduled({} as ScheduledController, s.env);
    expect(s.gw.g.fetches).toBe(0);
    expect(s.order().status).toBe("pending");
  });
});

// ------------------------------------------------------------------------------------------------ migration

describe("migration 0004", () => {
  it("is additive: existing orders and payments survive unchanged", () => {
    const dir = fileURLToPath(new URL("../migrations/", import.meta.url));
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    expect(files[3]).toBe("0004_payment_verification.sql");
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const f of files.slice(0, 3)) db.exec(readFileSync(dir + f, "utf8"));
    db.exec(`INSERT INTO products (id, slug, domain, name, description, price_paise, current_release) VALUES ('p','s','d','n','x',9900,'v1')`);
    db.exec(`INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency, status, razorpay_order_id)
             VALUES ('o','${REF}','p','s','v1','a@b.test',9900,'INR','pending','${RZ_ORDER}')`);
    db.exec(`INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency, signature_verified, callback_signature)
             VALUES ('x','o','${PAY}','${RZ_ORDER}','callback_received',9900,'INR',0,'${"a".repeat(64)}')`);
    const before = db.prepare("SELECT * FROM payments").all();
    const orderBefore = db.prepare("SELECT * FROM orders").all();

    db.exec(readFileSync(dir + files[3], "utf8"));

    const after = db.prepare("SELECT * FROM payments").get() as Record<string, unknown>;
    expect(after).toMatchObject(before[0] as Record<string, unknown>);
    expect(after).toMatchObject({ amount_refunded_paise: 0, confirmed_via: null });
    expect(db.prepare("SELECT * FROM orders").all()).toEqual(orderBefore);
    expect(db.prepare("SELECT count(*) AS c FROM refunds").get()).toEqual({ c: 0 });
  });
});

// ------------------------------------------------------------------------------------------------ SQL-level guards
// Handlers pre-check state, but the statements must be safe on their own: another request can change the row between
// the check and the write. These run the statements directly against a real SQLite with the real migrations.

describe("transition statements are safe without the handler pre-checks", () => {
  const exec = (s: ReturnType<typeof setup>, stmts: { sql: string; params: (string | number | null)[] }[]) => {
    s.sqlite.exec("BEGIN");
    for (const st of stmts) s.sqlite.prepare(st.sql).run(...st.params);
    s.sqlite.exec("COMMIT");
  };
  const cap = (over: Record<string, unknown> = {}) =>
    captureStatements({
      newPaymentRowId: "pay_row_new", orderId: "ord_1", razorpayOrderId: RZ_ORDER, razorpayPaymentId: PAY, amountPaise: 9900, currency: "INR",
      method: "card", capturedAt: "2030-01-01T10:00:00.000Z", checkoutSignatureVerified: false, via: "webhook", now: NOW, ...over,
    });
  const fail = () =>
    failureStatements({
      newPaymentRowId: "pay_row_new", orderId: "ord_1", razorpayOrderId: RZ_ORDER, razorpayPaymentId: PAY, amountPaise: 9900, currency: "INR",
      errorCode: "BAD_REQUEST_ERROR", errorDescription: "x", now: NOW,
    });

  it("a failure applied after a capture cannot downgrade it", () => {
    const s = setup();
    exec(s, cap());
    exec(s, fail());
    expect(s.payment()).toMatchObject({ status: "captured", error_code: null });
    expect(s.order().status).toBe("paid");
  });

  it("a capture applied after a refund cannot undo it", () => {
    const s = setup();
    exec(s, cap());
    exec(s, refundStatements({ newRefundRowId: "rfd_1", razorpayRefundId: "rfnd_1", razorpayPaymentId: PAY, orderId: "ord_1", amountPaise: 9900, currency: "INR", now: NOW }));
    exec(s, cap());
    expect(s.payment().status).toBe("refunded");
    expect(s.order().status).toBe("refunded");
  });

  it("a capture with the wrong amount or currency changes nothing", () => {
    const s = setup();
    exec(s, cap({ amountPaise: 100 }));
    exec(s, cap({ currency: "USD" }));
    expect(s.payment().status).toBe("callback_received");
    expect(s.order().status).toBe("pending");
  });

  it("a capture for an unrelated Razorpay order id changes nothing", () => {
    const s = setup();
    exec(s, cap({ razorpayOrderId: "order_Unrelated" }));
    expect(s.payment().status).toBe("callback_received");
    expect(s.order()).toMatchObject({ status: "pending", paid_at: null });
  });

  it("repeating a capture keeps the first paid_at and captured_at", () => {
    const s = setup();
    exec(s, cap());
    exec(s, cap({ now: "2031-01-01T00:00:00.000Z", capturedAt: "2031-01-01T00:00:00.000Z" }));
    expect(s.order().paid_at).toBe(NOW);
    expect(s.payment().captured_at).toBe("2030-01-01T10:00:00.000Z");
  });
});
