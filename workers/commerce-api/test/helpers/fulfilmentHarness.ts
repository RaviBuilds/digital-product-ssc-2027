/**
 * Phase 2D test harness. Drives the REAL Worker (fetch and scheduled handlers, outbox processor, download route) against
 * a real SQLite database built from the real migrations, with fakes only for the three external systems:
 *   - R2 (an in-memory bucket of harmless fixture bytes)
 *   - the email provider (mimics Resend's Idempotency-Key behaviour: a repeated key is not delivered twice)
 *   - Razorpay (a canned gateway)
 * No network, no real credentials, no production bucket.
 */
import { createHmac } from "node:crypto";
import { createWorker, type Env } from "../../src/index";
import { EmailDeliveryError, type ConfirmationEmail, type ConfirmationEmailProvider } from "../../src/email";
import { fulfilmentConfigFromEnv, processFulfilmentJobs, type FulfilmentContext } from "../../src/fulfilment";
import { deriveStatusToken, statusTokenHash } from "../../src/orders";
import { captureStatements, refundStatements, type GatewayOrder, type GatewayPayment } from "../../src/paymentCore";
import type { RazorpayClient } from "../../src/razorpay";
import type { FailureDetail, FailureKind } from "../../src/resendClient";
import { createTestDb, seedRelease, seedSscProduct, SSC_FIXTURE_ASSETS, type FixtureAsset } from "./sqliteD1";

export const REF = "PHX-R1HD35DZZSFDEBB70YYT";
export const RZ_ORDER = "order_U4ojKb5zU0JZuf";
export const PAY = "pay_U4opHO2JxDjbuk";
export const KEY_ID = "rzp_test_UnitTestKey123";
export const KEY_SECRET = "razorpay_secret_for_unit_tests_only";
export const WEBHOOK_SECRET = "webhook_secret_different_from_key_secret";
export const OTP_SECRET = "unit-test-secret-not-a-real-credential";
export const TOKEN_SECRET = "download-token-secret-for-unit-tests-only";
export const NOW = "2030-01-01T10:00:00.000Z";
export const BUYER_EMAIL = "buyer.private@example.com";
export const API = "https://api.phixl.online";

export const sign = (secret: string, message: string | Uint8Array) => createHmac("sha256", secret).update(message).digest("hex");
export const checkoutSig = (order = RZ_ORDER, pay = PAY) => sign(KEY_SECRET, `${order}|${pay}`);

export const gwPayment = (over: Partial<GatewayPayment> = {}): GatewayPayment => ({
  id: PAY, order_id: RZ_ORDER, amount: 9900, currency: "INR", status: "captured", captured: true, method: "card",
  amount_refunded: 0, error_code: null, error_description: null, created_at: 1_893_492_000, ...over,
});
export const gwOrder = (over: Partial<GatewayOrder> = {}): GatewayOrder => ({
  id: RZ_ORDER, amount: 9900, amount_paid: 9900, amount_due: 0, currency: "INR", receipt: REF, status: "paid", ...over,
});

export const evt = (event: string, payload: Record<string, unknown>) => ({ entity: "event", account_id: "acc_TEST", event, contains: Object.keys(payload), payload, created_at: 1_893_492_006 });
export const whPayment = (over: Record<string, unknown> = {}) => ({
  entity: { id: PAY, entity: "payment", amount: 9900, currency: "INR", status: "captured", order_id: RZ_ORDER, method: "card", amount_refunded: 0,
    refund_status: null, captured: true, email: BUYER_EMAIL, contact: "+919876543210", error_code: null, error_description: null, created_at: 1_893_492_000, ...over },
});
export const whRefund = (over: Record<string, unknown> = {}) => ({
  entity: { id: "rfnd_Full1", entity: "refund", amount: 9900, currency: "INR", payment_id: PAY, status: "processed", ...over },
});

/** Bytes that start like the real type but are harmless fixtures. */
export function fixtureBytes(kind: "pdf" | "html", size: number, tag = ""): Uint8Array {
  const head = kind === "pdf" ? `%PDF-1.4\n% PHIXL TEST FIXTURE ${tag}\n` : `<!doctype html><title>PHIXL TEST FIXTURE ${tag}</title><p>fixture</p>\n`;
  const out = new Uint8Array(size).fill(0x20);
  out.set(new TextEncoder().encode(head).subarray(0, size));
  return out;
}

export function fakeR2() {
  const objects = new Map<string, Uint8Array>();
  const state = { gets: [] as string[], onGet: null as null | ((key: string) => void), throwOnGet: false };
  const bucket = {
    async head(key: string) {
      const b = objects.get(key);
      return b ? { key, size: b.length } : null;
    },
    async get(key: string) {
      state.gets.push(key);
      if (state.throwOnGet) throw new Error("R2 unavailable");
      state.onGet?.(key);
      const b = objects.get(key);
      if (!b) return null;
      return {
        key,
        size: b.length,
        body: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(b); c.close(); } }),
        arrayBuffer: async () => b.slice().buffer,
      };
    },
  };
  return { objects, state, bucket: bucket as unknown as R2Bucket };
}

const detail = (kind: FailureKind, status: number | null, providerName: string | null = null): FailureDetail => ({
  kind, status, providerName, providerMessage: null, requestId: null, errorName: null, cause: null,
});

export type MailStep = "ok" | "down" | "timeout_before_accept" | "timeout_after_accept" | "rejected" | "bad_key" | "idempotency_conflict";

/** Mimics Resend: the same Idempotency-Key is delivered once, however many times it is sent. */
export function fakeMail() {
  const calls: ConfirmationEmail[] = [];
  const delivered = new Map<string, string>(); // idempotency key -> provider message id
  const script: MailStep[] = [];
  const provider: ConfirmationEmailProvider = {
    async sendConfirmation(email) {
      calls.push(structuredClone(email));
      const step = script.shift() ?? "ok";
      if (step === "down") throw new EmailDeliveryError("down", detail("provider_server_error", 503));
      if (step === "timeout_before_accept") throw new EmailDeliveryError("timeout", detail("timeout", null));
      if (step === "rejected") throw new EmailDeliveryError("rejected", detail("invalid_payload", 422, "validation_error"));
      if (step === "bad_key") throw new EmailDeliveryError("key", detail("invalid_api_key", 401, "invalid_api_key"));
      if (step === "idempotency_conflict") throw new EmailDeliveryError("conflict", detail("provider_rejected", 409, "invalid_idempotent_request"));
      let id = delivered.get(email.idempotencyKey);
      if (!id) {
        id = `msg_${delivered.size + 1}`;
        delivered.set(email.idempotencyKey, id);
      }
      if (step === "timeout_after_accept") throw new EmailDeliveryError("timeout", detail("timeout", null));
      return { messageId: id };
    },
  };
  return { provider, calls, delivered, script };
}

export interface HarnessOptions {
  release?: "published" | "draft" | "none";
  assets?: FixtureAsset[];
  env?: Record<string, string | undefined>;
  seedR2?: boolean;
  seedOrder?: boolean;
}

export async function harness(opts: HarnessOptions = {}) {
  const t = createTestDb();
  seedSscProduct(t.sqlite, { release: opts.release, assets: opts.assets });
  const r2 = fakeR2();
  const mail = fakeMail();
  const clock = { now: Date.parse(NOW) };
  const g = { payment: gwPayment(), order: gwOrder(), fetches: 0 };
  const razorpay: RazorpayClient = {
    async createOrder() { throw new Error("not used"); },
    async findOrderByReceipt() { throw new Error("not used"); },
    async fetchPayment() { g.fetches++; return structuredClone(g.payment); },
    async fetchOrder() { return structuredClone(g.order); },
  };
  const worker = createWorker({ now: () => new Date(clock.now), razorpay, confirmationEmail: mail.provider });
  const envVars: Record<string, string | undefined> = {
    ENVIRONMENT: "development",
    OTP_HASH_SECRET: OTP_SECRET,
    DOWNLOAD_TOKEN_SECRET: TOKEN_SECRET,
    RAZORPAY_MODE: "test",
    RAZORPAY_KEY_ID: KEY_ID,
    RAZORPAY_KEY_SECRET: KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    PUBLIC_API_BASE_URL: API,
    DOWNLOAD_TOKEN_TTL_HOURS: "72",
    DOWNLOAD_MAX_COUNT: "10",
    FULFILMENT_RETRY_BASE_SECONDS: "60",
    FULFILMENT_RETRY_MAX_SECONDS: "3600",
    FULFILMENT_MAX_ATTEMPTS: "5",
    ...opts.env,
  };
  const env = { ...envVars, DB: t.db, FILES: r2.bucket } as unknown as Env;

  const assets = opts.assets ?? SSC_FIXTURE_ASSETS;
  if (opts.seedR2 !== false) for (const a of assets) r2.objects.set(a.r2Key, fixtureBytes(a.contentType === "text/html" ? "html" : "pdf", a.sizeBytes, a.slug));

  const rows = (sql: string, ...p: unknown[]) => t.sqlite.prepare(sql).all(...(p as never[])) as Record<string, unknown>[];
  const one = (sql: string, ...p: unknown[]) => rows(sql, ...p)[0];
  const count = (table: string, where = "1=1") => Number(one(`SELECT count(*) AS c FROM ${table} WHERE ${where}`).c);

  const releaseFor = (productId = "prod_ssc_2027") => (one("SELECT id FROM product_releases WHERE product_id = ? ORDER BY created_at LIMIT 1", productId)?.id as string | undefined) ?? null;

  /** Inserts an open (pending) order pinned to the product's release, with a status token like POST /v1/orders issues. */
  async function seedOrder(
    o: { id?: string; ref?: string; rz?: string; payId?: string; productId?: string; slug?: string; version?: string; releaseId?: string | null; status?: string; email?: string; amount?: number } = {},
  ) {
    const id = o.id ?? "ord_1";
    const productId = o.productId ?? "prod_ssc_2027";
    const slug = o.slug ?? "ssc-2027";
    const token = await deriveStatusToken(OTP_SECRET, id);
    t.sqlite
      .prepare(
        `INSERT INTO orders (id, order_reference, product_id, product_slug, release_version, customer_email, amount_paise, currency, status,
                             razorpay_order_id, source_origin, idempotency_key, consent_accepted_at, consent_policy_version, created_at, updated_at,
                             product_release_id, status_token_hash, status_token_expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, 'http://localhost:3000', ?, '2030-01-01T08:59:00.000Z', 'terms-refund-v1',
                 '2030-01-01T09:00:00.000Z', '2030-01-01T09:00:00.000Z', ?, ?, '2030-01-02T09:00:00.000Z')`,
      )
      .run(id, o.ref ?? REF, productId, slug, o.version ?? (productId === "prod_ssc_2027" ? "v1.1" : "v1.0"), o.email ?? BUYER_EMAIL, o.amount ?? 9900,
        o.status ?? "pending", o.rz ?? RZ_ORDER, `key_${id}_0123456789abcdef`,
        o.releaseId === undefined ? releaseFor(productId) : o.releaseId, await statusTokenHash(OTP_SECRET, token));
    t.sqlite
      .prepare(
        `INSERT INTO payments (id, order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, currency, signature_verified, callback_signature, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'callback_received', ?, 'INR', 0, ?, '2030-01-01T09:01:00.000Z', '2030-01-01T09:01:00.000Z')`,
      )
      .run(`pay_row_${id}`, id, o.payId ?? PAY, o.rz ?? RZ_ORDER, o.amount ?? 9900, checkoutSig(o.rz ?? RZ_ORDER, o.payId ?? PAY));
    return { id, statusToken: token };
  }
  if (opts.seedOrder !== false) await seedOrder();

  const req = (path: string, init: RequestInit & { ip?: string; execCtx?: ExecutionContext } = {}) => {
    const { ip, execCtx, ...rest } = init;
    return worker.fetch(new Request(`${API}${path}`, { ...rest, headers: { "CF-Connecting-IP": ip ?? "203.0.113.9", ...(rest.headers as Record<string, string> | undefined) } }), env, execCtx);
  };

  const verify = (over: Record<string, unknown> = {}, execCtx?: ExecutionContext) =>
    req("/v1/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ orderReference: REF, razorpayPaymentId: PAY, razorpaySignature: checkoutSig(), ...over }),
      execCtx,
    });

  let n = 0;
  const hook = (body: unknown, o: { eventId?: string; execCtx?: ExecutionContext } = {}) => {
    const raw = JSON.stringify(body);
    return req("/v1/webhooks/razorpay", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Razorpay-Event-Id": o.eventId ?? `evt_${++n}`, "X-Razorpay-Signature": sign(WEBHOOK_SECRET, raw) },
      body: raw,
      execCtx: o.execCtx,
    });
  };
  const capturedEvent = () => evt("payment.captured", { payment: whPayment() });
  const refundEvent = (amount = 9900, id = "rfnd_Full1") => evt("refund.processed", { refund: whRefund({ amount, id }), payment: whPayment({ amount_refunded: amount }) });

  const status = (ref = REF, token: string | null | undefined, over: RequestInit & { ip?: string; execCtx?: ExecutionContext } = {}) =>
    req(`/v1/orders/${ref}/status`, { ...over, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(over.headers as Record<string, string> | undefined) } });
  const download = (token: string, slug: string, over: RequestInit & { ip?: string } = {}) => req(`/v1/download/${token}/${slug}`, over);

  const fctx = (over: Partial<FulfilmentContext> = {}): FulfilmentContext => ({
    db: t.db,
    files: r2.bucket,
    email: mail.provider,
    tokenSecret: TOKEN_SECRET,
    now: () => new Date(clock.now),
    config: fulfilmentConfigFromEnv(envVars as never),
    owner: "test",
    ...over,
  });
  const runOutbox = (o: { orderId?: string; limit?: number } = {}) => processFulfilmentJobs(fctx(), o);
  const advance = (seconds: number) => { clock.now += seconds * 1000; };

  /** Runs the shared capture statements directly (as verify/webhook/reconciliation do) to mark an order paid. */
  function markPaid(orderId = "ord_1", rz = RZ_ORDER, pay = PAY, amount = 9900) {
    t.sqlite.exec("BEGIN");
    for (const s of captureStatements({ newPaymentRowId: "pay_x", orderId, razorpayOrderId: rz, razorpayPaymentId: pay, amountPaise: amount, currency: "INR",
      method: "card", capturedAt: NOW, checkoutSignatureVerified: false, via: "webhook", now: new Date(clock.now).toISOString() })) t.sqlite.prepare(s.sql).run(...s.params);
    t.sqlite.exec("COMMIT");
  }
  function refund(orderId = "ord_1", pay = PAY, amount = 9900, id = "rfnd_Direct") {
    t.sqlite.exec("BEGIN");
    for (const s of refundStatements({ newRefundRowId: `rf_${id}`, razorpayRefundId: id, razorpayPaymentId: pay, orderId, amountPaise: amount, currency: "INR", now: new Date(clock.now).toISOString() }))
      t.sqlite.prepare(s.sql).run(...s.params);
    t.sqlite.exec("COMMIT");
  }

  /** Fake ExecutionContext that collects waitUntil promises so a test can await the background work. */
  const execCtx = () => {
    const pending: Promise<unknown>[] = [];
    return { ctx: { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {} } as unknown as ExecutionContext, settle: () => Promise.all(pending) };
  };

  /** The one plaintext download token for an order, read from the email the Worker sent (a test-only way to learn it). */
  const tokenFromEmail = (call = 0) => /\/v1\/download\/([0-9a-f]{64})\//.exec(mail.calls[call]?.text ?? "")?.[1] ?? "";

  return { ...t, r2, mail, clock, g, razorpay, worker, env, envVars, rows, one, count, releaseFor, seedOrder, req, verify, hook, capturedEvent, refundEvent,
    status, download, fctx, runOutbox, advance, markPaid, refund, execCtx, tokenFromEmail, seedRelease };
}

export type Harness = Awaited<ReturnType<typeof harness>>;

/** Paid through the real verify route, then the job is processed: the common starting point. */
export async function paidAndFulfilled(h: Harness) {
  expect_ok(await h.verify());
  const summary = await h.runOutbox();
  return { summary, token: h.tokenFromEmail() };
}
function expect_ok(res: Response) {
  if (res.status !== 200) throw new Error(`verify returned ${res.status}`);
}
