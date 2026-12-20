import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createWorker, type Env } from "../src/index";
import { POLICY_VERSION } from "../src/orders";
import { normalizeIndianMobile } from "../src/phone";
import { RazorpayError, assertTestMode, createRazorpayClient, type RazorpayClient, type RazorpayOrder } from "../src/razorpay";
import { createTestDb, seedSscProduct } from "./helpers/sqliteD1";

const OTP_SECRET = "unit-test-secret-not-a-real-credential";
const KEY_ID = "rzp_test_UnitTestKey123";
const KEY_SECRET = "razorpay_secret_for_unit_tests_only";
const ORIGIN = "http://localhost:3000";
const EMAIL = "buyer@example.com";
const PHONE = "9876543210";
const PHONE_E164 = "+919876543210";
const KEY = "idem-key-0123456789abcdef";

type RzMode = "ok" | "api_error" | "timeout_before_create" | "timeout_after_create" | "wrong_amount";

function fakeRazorpay() {
  const remote = new Map<string, RazorpayOrder>();
  const calls = { create: [] as { amountPaise: number; receipt: string; notes: Record<string, string> }[], find: 0 };
  const ctl = { mode: "ok" as RzMode, next: 1 };
  const client: RazorpayClient = {
    async createOrder(input) {
      calls.create.push(input);
      if (ctl.mode === "api_error") throw new RazorpayError("api", 400, "BAD_REQUEST_ERROR");
      if (ctl.mode === "timeout_before_create") throw new RazorpayError("timeout");
      const order: RazorpayOrder = {
        id: `order_Test${ctl.next++}`,
        amount: ctl.mode === "wrong_amount" ? 1 : input.amountPaise,
        currency: "INR",
        receipt: input.receipt,
        status: "created",
      };
      remote.set(input.receipt, order);
      if (ctl.mode === "timeout_after_create") throw new RazorpayError("timeout");
      return order;
    },
    async findOrderByReceipt(receipt) {
      calls.find++;
      return remote.get(receipt) ?? null;
    },
    // Phase 2C methods. Phase 2B tests never reach them.
    async fetchPayment() {
      throw new RazorpayError("network");
    },
    async fetchOrder() {
      throw new RazorpayError("network");
    },
  };
  return { client, calls, ctl, remote };
}

function setup(opts: { productActive?: number; environment?: string; mode?: string; keyId?: string; release?: "published" | "draft" | "none" } = {}) {
  const t = createTestDb();
  seedSscProduct(t.sqlite, { active: opts.productActive, release: opts.release });
  const clock = { now: Date.parse("2030-01-01T10:00:00.000Z") };
  const rz = fakeRazorpay();
  const worker = createWorker({ now: () => new Date(clock.now), razorpay: rz.client });
  const env = {
    ENVIRONMENT: opts.environment ?? "development",
    DB: t.db,
    OTP_HASH_SECRET: OTP_SECRET,
    OTP_TTL_MINUTES: "10",
    OTP_MAX_ATTEMPTS: "5",
    RAZORPAY_MODE: opts.mode ?? "test",
    RAZORPAY_KEY_ID: opts.keyId ?? KEY_ID,
    RAZORPAY_KEY_SECRET: KEY_SECRET,
  } as unknown as Env;

  const post = (path: string, body: unknown, ip = "203.0.113.7", origin: string = ORIGIN) =>
    worker.fetch(
      new Request(`https://api.phixl.online${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin, "CF-Connecting-IP": ip },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      env,
    );

  /** Phone-first checkout: a phone is required, the email is optional, and there is no OTP step. */
  const order = (over: Record<string, unknown> = {}, ip?: string) =>
    post("/v1/orders", { productSlug: "ssc-2027", phone: PHONE, email: EMAIL, acceptedTerms: true, idempotencyKey: KEY, ...over }, ip);
  const callback = (over: Record<string, unknown> = {}, ip?: string) =>
    post(
      "/v1/payments/callback",
      {
        orderReference: "PHX-AAAAAAAAAAAAAAAAAAAA",
        razorpayOrderId: "order_Test1",
        razorpayPaymentId: "pay_Test1",
        razorpaySignature: "a".repeat(64),
        ...over,
      },
      ip,
    );
  const rows = (sql: string, ...p: unknown[]) => t.sqlite.prepare(sql).all(...(p as never[])) as Record<string, unknown>[];
  return { ...t, rz, post, order, callback, clock, rows, env, worker };
}

afterEach(() => vi.restoreAllMocks());

describe("normalizeIndianMobile", () => {
  it("accepts the ways people type a number and stores +91XXXXXXXXXX", () => {
    for (const raw of ["9876543210", " 98765 43210 ", "98765-43210", "+91 98765 43210", "+919876543210", "919876543210", "09876543210", "(98765) 43210", "98765.43210"]) {
      expect(normalizeIndianMobile(raw), raw).toBe(PHONE_E164);
    }
  });

  it("rejects anything that is not a 10-digit Indian mobile", () => {
    for (const raw of ["", "12345", "5876543210", "0123456789", "98765432101", "987654321", "+14155550123", "+449876543210", "abcdefghij", "98765 4321a", "9876543210; DROP", "91 91 9876543210"]) {
      expect(normalizeIndianMobile(raw), raw).toBeNull();
    }
  });
});

describe("POST /v1/orders: success path", () => {
  it("creates a Razorpay order with the D1 price in integer paise and returns public checkout data only", async () => {
    const s = setup();
    const res = await s.order();
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);

    expect(s.rz.calls.create).toHaveLength(1);
    expect(s.rz.calls.create[0].amountPaise).toBe(14900);
    expect(Number.isInteger(s.rz.calls.create[0].amountPaise)).toBe(true);
    expect(s.rz.calls.create[0].receipt).toMatch(/^PHX-[0-9A-Z]{20}$/);
    // Normalised phone and email travel in the Razorpay order notes.
    expect(s.rz.calls.create[0].notes).toEqual({
      order_reference: s.rz.calls.create[0].receipt,
      product_slug: "ssc-2027",
      phone: PHONE_E164,
      email: EMAIL,
    });

    expect(body).toEqual({
      orderReference: s.rz.calls.create[0].receipt,
      razorpayOrderId: "order_Test1",
      keyId: KEY_ID,
      amountPaise: 14900,
      currency: "INR",
      productName: "SSC 2027 Marathi Study Planner",
      email: EMAIL,
      phone: PHONE_E164,
      statusToken: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    // No secret, hash or internal id in the response.
    for (const secret of [KEY_SECRET, OTP_SECRET, "prod_ssc_2027", "ord_"]) expect(text).not.toContain(secret);
  });

  it("works with a phone only: no email is needed and the order stores an empty email", async () => {
    const s = setup();
    for (const noEmail of [{ email: "" }, { email: undefined }, { email: null }, { email: "   " }]) {
      const s2 = setup();
      const res = await s2.order(noEmail);
      expect(res.status, JSON.stringify(noEmail)).toBe(200);
      const body = (await res.json()) as { email: string; phone: string };
      expect(body.email).toBe("");
      expect(body.phone).toBe(PHONE_E164);
      expect(s2.rows("SELECT customer_email, customer_phone FROM orders")).toEqual([{ customer_email: "", customer_phone: PHONE_E164 }]);
      // The notes carry the phone but no email key.
      expect(s2.rz.calls.create[0].notes).toEqual({ order_reference: s2.rz.calls.create[0].receipt, product_slug: "ssc-2027", phone: PHONE_E164 });
    }
    // Same with the property omitted altogether.
    const res = await s.post("/v1/orders", { productSlug: "ssc-2027", phone: PHONE, acceptedTerms: true, idempotencyKey: KEY });
    expect(res.status).toBe(200);
  });

  it("normalises the phone and lower-cases and trims the email before storing", async () => {
    const s = setup();
    const res = await s.order({ phone: "+91 98765-43210", email: "  Buyer@Example.COM " });
    expect(res.status).toBe(200);
    expect(s.rows("SELECT customer_email, customer_phone FROM orders")).toEqual([{ customer_email: EMAIL, customer_phone: PHONE_E164 }]);
  });

  it("needs no email verification: nothing is read from or written to email_verifications", async () => {
    const s = setup();
    expect((await s.order()).status).toBe(200);
    expect(s.rows("SELECT * FROM email_verifications")).toHaveLength(0);
    expect(s.rows("SELECT verification_id FROM orders")[0].verification_id).toBeNull();
  });

  it("still accepts (and ignores) a leftover emailVerificationToken from a storefront tab opened before this release", async () => {
    const s = setup();
    const res = await s.order({ emailVerificationToken: "t".repeat(43) });
    expect(res.status).toBe(200);
    expect(s.rows("SELECT verification_id FROM orders")[0].verification_id).toBeNull();
  });

  it("stores local reference, Razorpay id, product, price, email, phone, consent version and timestamp", async () => {
    const s = setup();
    await s.order();
    const [o] = s.rows("SELECT * FROM orders");
    expect(o).toMatchObject({
      order_reference: s.rz.calls.create[0].receipt,
      razorpay_order_id: "order_Test1",
      product_id: "prod_ssc_2027",
      product_slug: "ssc-2027",
      release_version: "v1.1",
      customer_email: EMAIL,
      customer_phone: PHONE_E164,
      amount_paise: 14900,
      currency: "INR",
      status: "created",
      idempotency_key: KEY,
      consent_policy_version: POLICY_VERSION,
      consent_accepted_at: "2030-01-01T10:00:00.000Z",
      created_at: "2030-01-01T10:00:00.000Z",
      updated_at: expect.any(String),
    });
  });

  it("releases nothing: no download token and no paid state is created", async () => {
    const s = setup();
    await s.order();
    expect(s.rows("SELECT * FROM download_tokens")).toHaveLength(0);
    expect(s.rows("SELECT * FROM payments")).toHaveLength(0);
    expect(s.rows("SELECT paid_at, status FROM orders")[0]).toEqual({ paid_at: null, status: "created" });
  });
});

describe("POST /v1/orders: rejections", () => {
  const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;

  it("never accepts an amount, currency or status from the browser", async () => {
    for (const extra of [{ amount: 1 }, { amountPaise: 1 }, { currency: "USD" }, { status: "paid" }, { price: 1 }]) {
      const s = setup();
      const res = await s.order(extra);
      expect(res.status).toBe(400);
      expect(await code(res)).toBe("invalid_request");
      expect(s.rz.calls.create).toHaveLength(0);
      expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
    }
  });

  it("requires a valid Indian mobile number", async () => {
    for (const phone of [undefined, "", "12345", "5876543210", "+14155550123", "not-a-phone"]) {
      const s = setup();
      const res = await s.order({ phone });
      expect(res.status, String(phone)).toBe(400);
      expect(await code(res)).toBe("invalid_request");
      expect(s.rz.calls.create).toHaveLength(0);
      expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
    }
  });

  it("rejects a malformed email when one is given", async () => {
    for (const email of ["not-an-email", "a@b", "two@@example.com", "spaces in@example.com"]) {
      const s = setup();
      const res = await s.order({ email });
      expect(res.status, email).toBe(400);
      expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
    }
  });

  it("rejects an unknown product", async () => {
    const s = setup();
    const res = await s.order({ productSlug: "no-such-product" });
    expect(res.status).toBe(404);
    expect(s.rz.calls.create).toHaveLength(0);
  });

  it("rejects an inactive product", async () => {
    const s = setup({ productActive: 0 });
    const res = await s.order();
    expect(res.status).toBe(404);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
  });

  it("requires terms consent on the server", async () => {
    const s = setup();
    const res = await s.order({ acceptedTerms: false });
    expect(res.status).toBe(400);
    expect(await code(res)).toBe("terms_not_accepted");
    const missing = await s.post("/v1/orders", { productSlug: "ssc-2027", phone: PHONE, idempotencyKey: KEY });
    expect(missing.status).toBe(400);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
    // The customer can still accept and pay with the same key.
    expect((await s.order()).status).toBe(200);
  });

  it("rejects a bad idempotency key", async () => {
    const s = setup();
    expect((await s.order({ idempotencyKey: "short" })).status).toBe(400);
    expect((await s.order({ idempotencyKey: undefined })).status).toBe(400);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
  });

  it("enforces the product origin in production", async () => {
    const s = setup({ environment: "production" });
    const res = await s.post("/v1/orders", { productSlug: "ssc-2027", phone: PHONE, acceptedTerms: true, idempotencyKey: KEY }, "203.0.113.7", "https://other.phixl.online");
    expect(res.status).toBe(403);
  });

  it("rate limits order creation per IP on the server", async () => {
    const s = setup();
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await s.order({ idempotencyKey: `rate-key-${String(i).padStart(10, "0")}` }, "198.51.100.9")).status;
    expect(last).toBe(429);
  });
});

describe("Idempotency and retry safety", () => {
  it("double click: two simultaneous requests create exactly one local order and one Razorpay order", async () => {
    const s = setup();
    const [a, b] = await Promise.all([s.order(), s.order()]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const [ja, jb] = [await a.json(), await b.json()];
    expect(ja).toEqual(jb);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
    expect(s.rz.remote.size).toBe(1);
  });

  it("different keys are different orders (a new attempt after the inputs changed)", async () => {
    const s = setup();
    expect((await s.order({ idempotencyKey: "key-aaaaaaaaaaaaaaaaaaaa" })).status).toBe(200);
    expect((await s.order({ idempotencyKey: "key-bbbbbbbbbbbbbbbbbbbb", phone: "9123456789" })).status).toBe(200);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(2);
  });

  it("browser retry with the same key returns the same order without a second Razorpay call", async () => {
    const s = setup();
    const first = await (await s.order()).json();
    const second = await (await s.order()).json();
    expect(second).toEqual(first);
    expect(s.rz.calls.create).toHaveLength(1);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
  });

  it("a retry with the same key but another phone or email is a conflict, not a second order", async () => {
    const s = setup();
    await s.order();
    for (const over of [{ email: "attacker@example.com" }, { phone: "9123456789" }, { email: "" }]) {
      const res = await s.order(over);
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("idempotency_conflict");
    }
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
    expect(s.rz.calls.create).toHaveLength(1);
  });

  it("a phone-only order can be retried with the same key", async () => {
    const s = setup();
    const a = await (await s.order({ email: "" })).json();
    const b = await (await s.order({ email: "" })).json();
    expect(b).toEqual(a);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
  });

  it("does not reopen checkout for an order that already returned from payment", async () => {
    const s = setup();
    const o = (await (await s.order()).json()) as { orderReference: string; razorpayOrderId: string };
    expect((await s.callback({ orderReference: o.orderReference, razorpayOrderId: o.razorpayOrderId })).status).toBe(200);
    const retry = await s.order();
    expect(retry.status).toBe(409);
    expect(((await retry.json()) as { error: { code: string } }).error.code).toBe("order_not_payable");
  });
});

describe("Razorpay failures and reconciliation", () => {
  it("Razorpay API error: safe error, no charge, local order kept, retry then succeeds on the same order", async () => {
    const s = setup();
    s.rz.ctl.mode = "api_error";
    const res = await s.order();
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text).error.code).toBe("payment_provider_error");
    expect(text).not.toContain("BAD_REQUEST_ERROR");
    expect(s.rows("SELECT razorpay_order_id, status FROM orders")).toEqual([{ razorpay_order_id: null, status: "created" }]);

    s.rz.ctl.mode = "ok";
    const retry = await s.order();
    expect(retry.status).toBe(200);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
    expect(s.rows("SELECT razorpay_order_id FROM orders")[0].razorpay_order_id).toBe("order_Test1");
  });

  it("timeout after Razorpay created the order: the retry adopts it by receipt instead of creating a second one", async () => {
    const s = setup();
    s.rz.ctl.mode = "timeout_after_create";
    const res = await s.order();
    expect(res.status).toBe(504);
    expect(JSON.parse(await res.text()).error.code).toBe("payment_provider_timeout");
    expect(s.rz.remote.size).toBe(1); // Razorpay did create it

    s.rz.ctl.mode = "ok";
    const retry = await s.order();
    expect(retry.status).toBe(200);
    const body = (await retry.json()) as { razorpayOrderId: string };
    expect(body.razorpayOrderId).toBe("order_Test1");
    expect(s.rz.remote.size).toBe(1); // still exactly one Razorpay order
    expect(s.rz.calls.create).toHaveLength(1);
    expect(s.rz.calls.find).toBe(1);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
  });

  it("timeout before Razorpay created anything: the retry creates the order once", async () => {
    const s = setup();
    s.rz.ctl.mode = "timeout_before_create";
    expect((await s.order()).status).toBe(504);
    s.rz.ctl.mode = "ok";
    expect((await s.order()).status).toBe(200);
    expect(s.rz.remote.size).toBe(1);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
  });

  it("refuses to adopt a Razorpay order whose amount differs from the local order", async () => {
    const s = setup();
    s.rz.ctl.mode = "timeout_before_create";
    await s.order();
    s.rz.remote.set(s.rz.calls.create[0].receipt, { id: "order_Bad", amount: 1, currency: "INR", receipt: s.rz.calls.create[0].receipt, status: "created" });
    s.rz.ctl.mode = "ok";
    const res = await s.order();
    expect(res.status).toBe(502);
    expect(s.rows("SELECT razorpay_order_id FROM orders")[0].razorpay_order_id).toBeNull();
  });

  it("refuses to run with live mode or a live key outside production, and never calls Razorpay", async () => {
    for (const o of [{ mode: "live" }, { keyId: "rzp_live_abc123" }, { mode: "" }]) {
      const s = setup(o);
      const res = await s.order();
      expect(res.status).toBe(500);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("server_misconfigured");
      expect(s.rz.calls.create).toHaveLength(0);
      expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
    }
    expect(assertTestMode("test", { keyId: "rzp_test_x1", keySecret: "s" })).not.toBeNull();
    expect(assertTestMode("test", { keyId: "rzp_live_x1", keySecret: "s" })).toBeNull();
    expect(assertTestMode("live", { keyId: "rzp_test_x1", keySecret: "s" })).toBeNull();
  });

  it("does not log secrets, the phone number or the customer email", async () => {
    const s = setup();
    const logs: string[] = [];
    for (const m of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
    }
    s.rz.ctl.mode = "api_error";
    await s.order();
    s.rz.ctl.mode = "ok";
    await s.order();
    await s.callback();
    const all = logs.join("\n");
    expect(all).toContain("razorpay api"); // failures are logged, but only the kind and status
    for (const secret of [KEY_SECRET, KEY_ID, EMAIL, OTP_SECRET, PHONE, PHONE_E164]) expect(all).not.toContain(secret);
  });
});

describe("Razorpay client", () => {
  const creds = { keyId: KEY_ID, keySecret: KEY_SECRET };
  const okOrder = { id: "order_X1", amount: 9900, currency: "INR", receipt: "PHX-R", status: "created" };
  const input = { amountPaise: 9900, receipt: "PHX-R", notes: {} };
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("sends Basic auth, INR and integer paise to the Orders API", async () => {
    const fetchMock = vi.fn(reply(200, okOrder));
    await createRazorpayClient(creds, fetchMock as unknown as typeof fetch).createOrder(input);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.razorpay.com/v1/orders");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${btoa(`${KEY_ID}:${KEY_SECRET}`)}`);
    expect(JSON.parse(init.body as string)).toEqual({ amount: 9900, currency: "INR", receipt: "PHX-R", notes: {} });
  });

  it("validates the response: wrong amount, currency, receipt or shape is rejected", async () => {
    for (const bad of [{ ...okOrder, amount: 1 }, { ...okOrder, currency: "USD" }, { ...okOrder, receipt: "other" }, { ...okOrder, id: "x" }, { nope: true }]) {
      await expect(createRazorpayClient(creds, reply(200, bad)).createOrder(input)).rejects.toMatchObject({ kind: "invalid_response" });
    }
  });

  it("maps an error body to kind 'api' without leaking the description or credentials", async () => {
    const err = await createRazorpayClient(creds, reply(401, { error: { code: "BAD_REQUEST_ERROR", description: `key ${KEY_SECRET} invalid` } }))
      .createOrder(input)
      .catch((e: Error) => e);
    expect(err).toMatchObject({ kind: "api", status: 401, providerCode: "BAD_REQUEST_ERROR" });
    expect((err as Error).message).not.toContain(KEY_SECRET);
  });

  it("times out instead of hanging", async () => {
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as unknown as typeof fetch;
    await expect(createRazorpayClient(creds, hang, 20).createOrder(input)).rejects.toMatchObject({ kind: "timeout" });
  });

  it("reports a network failure", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(createRazorpayClient(creds, down).createOrder(input)).rejects.toMatchObject({ kind: "network" });
  });

  it("finds an order by receipt and ignores items with another receipt", async () => {
    const list = reply(200, { items: [{ ...okOrder, receipt: "someone-else" }, okOrder] });
    expect((await createRazorpayClient(creds, list).findOrderByReceipt("PHX-R"))?.id).toBe("order_X1");
    expect(await createRazorpayClient(creds, reply(200, { items: [] })).findOrderByReceipt("PHX-R")).toBeNull();
  });
});

describe("POST /v1/payments/callback", () => {
  async function paidAttempt(s: ReturnType<typeof setup>, over: Record<string, unknown> = {}) {
    return (await (await s.order(over)).json()) as { orderReference: string; razorpayOrderId: string };
  }

  it("records the callback as pending verification and never as paid", async () => {
    const s = setup();
    const o = await paidAttempt(s);
    const res = await s.callback({ orderReference: o.orderReference, razorpayOrderId: o.razorpayOrderId });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ received: true, orderReference: o.orderReference, verification: "pending" });
    expect(text.toLowerCase()).not.toContain("success");

    expect(s.rows("SELECT status, paid_at FROM orders")[0]).toEqual({ status: "pending", paid_at: null });
    const [p] = s.rows("SELECT * FROM payments");
    expect(p).toMatchObject({
      razorpay_payment_id: "pay_Test1",
      razorpay_order_id: o.razorpayOrderId,
      status: "callback_received",
      signature_verified: 0,
      amount_paise: 14900,
      captured_at: null,
    });
    expect(s.rows("SELECT * FROM download_tokens")).toHaveLength(0);
  });

  it("is idempotent for a repeated callback", async () => {
    const s = setup();
    const o = await paidAttempt(s);
    const args = { orderReference: o.orderReference, razorpayOrderId: o.razorpayOrderId };
    expect((await s.callback(args)).status).toBe(200);
    expect((await s.callback(args)).status).toBe(200);
    expect(s.rows("SELECT * FROM payments")).toHaveLength(1);
  });

  it("rejects an unknown order and a mismatched Razorpay order id identically", async () => {
    const s = setup();
    const o = await paidAttempt(s);
    const unknown = await s.callback({ orderReference: "PHX-ZZZZZZZZZZZZZZZZZZZZ", razorpayOrderId: o.razorpayOrderId });
    const mismatch = await s.callback({ orderReference: o.orderReference, razorpayOrderId: "order_Different" });
    expect(unknown.status).toBe(404);
    expect(mismatch.status).toBe(404);
    expect(await unknown.text()).toBe(await mismatch.text());
    expect(s.rows("SELECT * FROM payments")).toHaveLength(0);
    expect(s.rows("SELECT status FROM orders")[0].status).toBe("created");
  });

  it("rejects malformed callback fields", async () => {
    const s = setup();
    const o = await paidAttempt(s);
    const base = { orderReference: o.orderReference, razorpayOrderId: o.razorpayOrderId };
    for (const bad of [{ razorpaySignature: "xyz" }, { razorpayPaymentId: "not-a-payment" }, { razorpayOrderId: "nope" }, { status: "paid" }]) {
      expect((await s.callback({ ...base, ...bad })).status).toBe(400);
    }
    expect(s.rows("SELECT * FROM payments")).toHaveLength(0);
  });

  it("does not let a payment id be attached to a second order", async () => {
    const s = setup();
    const a = await paidAttempt(s);
    const b = await paidAttempt(s, { phone: "9123456789", idempotencyKey: "second-key-0123456789ab" });
    expect((await s.callback({ orderReference: a.orderReference, razorpayOrderId: a.razorpayOrderId })).status).toBe(200);
    const res = await s.callback({ orderReference: b.orderReference, razorpayOrderId: b.razorpayOrderId });
    expect(res.status).toBe(409);
    expect(s.rows("SELECT status FROM orders WHERE order_reference = ?", b.orderReference)[0].status).toBe("created");
  });

  it("never overwrites a later server-side status from the browser", async () => {
    const s = setup();
    const o = await paidAttempt(s);
    s.sqlite.prepare("UPDATE orders SET status = 'paid'").run(); // simulates a future Phase 2C result
    expect((await s.callback({ orderReference: o.orderReference, razorpayOrderId: o.razorpayOrderId })).status).toBe(200);
    expect(s.rows("SELECT status FROM orders")[0].status).toBe("paid");
  });
});

describe("Migration 0003", () => {
  it("is additive and preserves existing orders, payments and verifications", () => {
    const dir = fileURLToPath(new URL("../migrations/", import.meta.url));
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const f of ["0001_init.sql", "0002_email_otp.sql"]) db.exec(readFileSync(dir + f, "utf8"));
    db.exec(`INSERT INTO products (id, slug, domain, name, description, price_paise, current_release) VALUES ('p','s','d.example','n','d',9900,'v1')`);
    db.exec(`INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency, razorpay_order_id)
             VALUES ('o1','PHX-OLD','p','s','v1','old@example.com',9900,'INR','order_old')`);
    db.exec(`INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency) VALUES ('pay1','o1','pay_old','order_old','captured',9900,'INR')`);

    db.exec(readFileSync(dir + "0003_razorpay_orders.sql", "utf8"));

    expect(db.prepare("SELECT customer_email, razorpay_order_id, idempotency_key, verification_id, consent_accepted_at FROM orders").all()).toEqual([
      { customer_email: "old@example.com", razorpay_order_id: "order_old", idempotency_key: null, verification_id: null, consent_accepted_at: null },
    ]);
    expect(db.prepare("SELECT status, callback_signature FROM payments").all()).toEqual([{ status: "captured", callback_signature: null }]);
    // Old rows without a key do not collide on the unique indexes.
    db.exec(`INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency)
             VALUES ('o2','PHX-OLD2','p','s','v1','x@example.com',9900,'INR')`);
  });
});


describe("Migration 0008", () => {
  it("adds customer_phone without touching existing orders, and an order with no email is stored with an empty string", () => {
    const dir = fileURLToPath(new URL("../migrations/", import.meta.url));
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files.filter((n) => n < "0008")) db.exec(readFileSync(dir + f, "utf8"));
    db.exec(`INSERT INTO products (id, slug, domain, name, description, price_paise, current_release) VALUES ('p','s','d.example','n','d',9900,'v1')`);
    db.exec(`INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency, status, paid_at)
             VALUES ('o1','PHX-OLD','p','s','v1','old@example.com',9900,'INR','paid','2030-01-01T00:00:00.000Z')`);

    db.exec(readFileSync(dir + "0008_customer_phone.sql", "utf8"));

    expect(db.prepare("SELECT customer_email, customer_phone, status, paid_at, amount_paise FROM orders").all()).toEqual([
      { customer_email: "old@example.com", customer_phone: null, status: "paid", paid_at: "2030-01-01T00:00:00.000Z", amount_paise: 9900 },
    ]);
    // customer_email is still NOT NULL on the live table, so a phone-only order must store "" (never NULL).
    expect(() =>
      db.exec(`INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency)
               VALUES ('o2','PHX-NULL','p','s','v1',NULL,9900,'INR')`),
    ).toThrow(/NOT NULL/);
    db.exec(`INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, customer_phone, amount_paise, currency)
             VALUES ('o3','PHX-NOEMAIL','p','s','v1','','+919876543210',9900,'INR')`);
    expect(db.prepare("SELECT customer_email, customer_phone FROM orders WHERE id = 'o3'").all()).toEqual([{ customer_email: "", customer_phone: "+919876543210" }]);
  });
});

// ------------------------------------------------------------------------------------------------ Phase 2D: release pinning and the status token

describe("Phase 2D: orders are pinned to the published release and carry a hashed status token", () => {
  it("pins the new order to the current published release and preserves its version", async () => {
    const s = setup();
    expect((await s.order()).status).toBe(200);
    const row = s.rows("SELECT product_release_id, release_version FROM orders")[0];
    const rel = s.rows("SELECT id, version, status, is_current FROM product_releases WHERE product_id='prod_ssc_2027'")[0];
    expect(row).toEqual({ product_release_id: rel.id, release_version: "v1.1" });
    expect(rel).toMatchObject({ status: "published", is_current: 1 });
  });

  it("refuses to sell a DRAFT release and creates nothing", async () => {
    const s = setup({ release: "draft" });
    const res = await s.order();
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("release_unavailable");
    expect(s.rows("SELECT * FROM orders")).toHaveLength(0);
    expect(s.rz.calls.create).toHaveLength(0);
  });

  it("refuses a product with no release at all", async () => {
    const s = setup({ release: "none" });
    expect((await s.order()).status).toBe(409);
    expect(s.rz.calls.create).toHaveLength(0);
  });

  it("returns a status token, stores only its keyed hash with a 24 hour expiry, and a retry returns the SAME token", async () => {
    const s = setup();
    const first = (await (await s.order()).json()) as { statusToken: string };
    expect(first.statusToken).toMatch(/^[0-9a-f]{64}$/);
    const row = s.rows("SELECT status_token_hash, status_token_expires_at FROM orders")[0];
    expect(row.status_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.status_token_hash).not.toBe(first.statusToken);
    expect(row.status_token_expires_at).toBe(new Date(s.clock.now + 24 * 3600_000).toISOString());
    expect(s.allCellValues().some((v) => v.includes(first.statusToken))).toBe(false);

    const again = (await (await s.order()).json()) as { statusToken: string };
    expect(again.statusToken).toBe(first.statusToken);
    expect(s.rows("SELECT * FROM orders")).toHaveLength(1);
  });

  it("two simultaneous requests both receive the same, working status token", async () => {
    const s = setup();
    const [a, b] = (await Promise.all([s.order(), s.order()])).map((r) => r.json() as Promise<{ statusToken: string; orderReference: string }>);
    const [ja, jb] = [await a, await b];
    expect(ja.statusToken).toBe(jb.statusToken);
    const res = await s.worker.fetch(
      new Request(`https://api.phixl.online/v1/orders/${ja.orderReference}/status`, { headers: { Authorization: `Bearer ${ja.statusToken}`, "CF-Connecting-IP": "203.0.113.7" } }),
      s.env,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ stage: "payment_pending", terminal: false, customerPhone: PHONE_E164, customerEmail: EMAIL });
  });

  it("the release pin of an order can never be changed afterwards", async () => {
    const s = setup();
    await s.order();
    expect(() => s.sqlite.prepare("UPDATE orders SET product_release_id = NULL").run()).toThrow(/immutable/);
    expect(() => s.sqlite.prepare("UPDATE orders SET release_version = 'v9'").run()).toThrow(/immutable/);
  });
});
