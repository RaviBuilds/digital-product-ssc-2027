/**
 * PHIXL commerce API (Cloudflare Worker) - Phase 1.5: product reads come from D1.
 *
 * Implemented: GET /v1/products/:slug, POST /v1/email/send-otp, POST /v1/email/verify-otp (Phase 2A),
 * Checkout is phone-required, email-optional, with NO pre-payment email OTP (the OTP routes remain for compatibility).
 * Phase 2B: POST /v1/orders (Razorpay order creation) and POST /v1/payments/callback (records the browser callback as UNVERIFIED).
 * Phase 2C: POST /v1/payments/verify (checkout signature + Razorpay API confirmation), POST /v1/webhooks/razorpay
 * (raw-body HMAC, event dedupe) and a scheduled reconciliation of pending orders (no public HTTP route).
 * CORS for registered product domains, consistent errors.
 * Phase 2D: GET /v1/orders/:reference/status (bearer capability token), GET /v1/download/:token/:assetSlug (private R2, streamed),
 * and the fulfilment outbox (claimed by the scheduled handler, and nudged after a payment is confirmed or a status is read).
 */
import { AllowlistedEmailProvider, DryRunConfirmationProvider, EmailProvider, ResendProvider, type ConfirmationEmailProvider } from "./email";
import { handleDownload } from "./downloads";
import { fulfilmentConfigFromEnv, processFulfilmentJobs, type FulfilmentContext } from "./fulfilment";
import { getOrderStatus } from "./orderStatus";
import { hashIp, sendOtp, verifyOtp, type OtpContext, type ProductRef } from "./otp";
import { findProductBySlug, listActiveProductDomains } from "./products";
import { createOrder, hashIpFor, recordPaymentCallback, type Failure, type OrderContext } from "./orders";
import { signRecoveryToken } from "./recoveryToken";
import { verifyPayment, type PaymentContext } from "./payments";
import { createRazorpayClient, resolveRazorpayCredentials, type RazorpayClient } from "./razorpay";
import { reconcilePendingOrders } from "./reconcile";
import { createOrderSchema, issuePaths, paymentCallbackSchema, sendOtpSchema, verifyOtpSchema, verifyPaymentSchema } from "./schemas";
import { handleRazorpayWebhook } from "./webhooks";
import type { ApiErrorBody, SendOtpResponse, VerifyOtpResponse } from "@phixl/shared-types";
import type { ZodType } from "zod";

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  ENVIRONMENT: string;
  RAZORPAY_MODE: string;
  OTP_TTL_MINUTES: string;
  OTP_MAX_ATTEMPTS: string;
  DOWNLOAD_TOKEN_TTL_HOURS: string;
  DOWNLOAD_MAX_COUNT: string;
  /** Public origin of this API, used to build download links in emails (no request header is trusted for that). */
  PUBLIC_API_BASE_URL?: string;
  /** "dryrun" skips Resend for fulfilment email. Honoured only when ENVIRONMENT is "development". */
  FULFILMENT_EMAIL_MODE?: string;
  FULFILMENT_MAX_ATTEMPTS?: string;
  FULFILMENT_RETRY_BASE_SECONDS?: string;
  FULFILMENT_RETRY_MAX_SECONDS?: string;
  FULFILMENT_LEASE_SECONDS?: string;
  FULFILMENT_BATCH_SIZE?: string;
  EMAIL_MAX_MESSAGE_BYTES?: string;
  EMAIL_MAX_ATTACHMENT_BYTES?: string;
  /** Staging only. Comma separated recipients the Worker may email. Empty or missing blocks every send on staging. */
  STAGING_EMAIL_ALLOWLIST?: string;
  /** Staging/development only. Comma separated extra browser origins (for example a Cloudflare Pages preview URL). Ignored in production. */
  EXTRA_ALLOWED_ORIGINS?: string;
  // Secrets (set with `wrangler secret put`, never in source):
  RAZORPAY_KEY_ID: string;
  RAZORPAY_KEY_SECRET: string;
  RAZORPAY_WEBHOOK_SECRET: string;
  RESEND_API_KEY: string;
  OTP_HASH_SECRET: string;
  DOWNLOAD_TOKEN_SECRET: string;
}

const DEV_ORIGINS = ["http://localhost:3000"];

export async function allowedOrigins(env: Pick<Env, "ENVIRONMENT" | "DB"> & { EXTRA_ALLOWED_ORIGINS?: string }): Promise<string[]> {
  const prod = (await listActiveProductDomains(env.DB)).map((d) => `https://${d}`);
  if (env.ENVIRONMENT === "production") return prod;
  const extra = (env.EXTRA_ALLOWED_ORIGINS ?? "").split(/[\s,]+/).filter((o) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o));
  return [...prod, ...DEV_ORIGINS, ...extra];
}

/** CORS only controls which browser origins may read responses. It is not authentication. */
async function corsHeaders(
  request: Request,
  env: Pick<Env, "ENVIRONMENT" | "DB"> & { EXTRA_ALLOWED_ORIGINS?: string },
): Promise<Record<string, string>> {
  const origin = request.headers.get("Origin");
  if (!origin || !(await allowedOrigins(env)).includes(origin)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
  details?: unknown,
): Response {
  const body: ApiErrorBody = { error: { code, message, ...(details === undefined ? {} : { details }) } };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function json(data: unknown, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export interface Deps {
  /** Tests inject a fake provider. Default: Resend using the RESEND_API_KEY secret. */
  emailProvider?: EmailProvider;
  now?: () => Date;
  /** Tests inject a fake Razorpay client. Default: the real Orders API client using the Worker secrets. */
  razorpay?: RazorpayClient;
  /** Tests inject a fake confirmation-email provider. Default: Resend (or the local dry-run provider). */
  confirmationEmail?: ConfirmationEmailProvider;
}

const MAX_BODY_BYTES = 2048;

const OTP_MESSAGES = {
  email_delivery_failed: "We could not send the verification email. Please try again.",
  otp_cooldown: "Please wait before requesting another code.",
  rate_limited: "Too many requests. Please try again later.",
  otp_invalid: "That code is not correct.",
  otp_expired: "That code has expired. Request a new one.",
  otp_attempts_exceeded: "Too many incorrect attempts. Request a new code.",
} as const;

function retryHeaders(cors: Record<string, string>, seconds: number): Record<string, string> {
  return { ...cors, "Retry-After": String(seconds) };
}

/** Reads and schema-validates a small JSON body. Returns a Response on any problem. */
async function parseBody<T>(
  request: Request,
  schema: ZodType<T>,
  cors: Record<string, string>,
): Promise<{ data: T } | { error: Response }> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return { error: errorResponse(413, "payload_too_large", "Request body is too large.", cors) };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: errorResponse(400, "invalid_json", "Request body must be valid JSON.", cors) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      error: errorResponse(400, "invalid_request", "Request is invalid.", cors, { fields: issuePaths(parsed.error) }),
    };
  }
  return { data: parsed.data };
}

/** Client IP as set by Cloudflare. Browser-controlled headers such as X-Forwarded-For are ignored. */
function clientIp(request: Request, env: Env): string | null {
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) return ip;
  // `wrangler dev` does not add the header. Production always has it, so fail closed there.
  return env.ENVIRONMENT === "production" ? null : "127.0.0.1";
}

function clampInt(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

async function handleOtp(
  kind: "send" | "verify",
  request: Request,
  env: Env,
  deps: Deps,
  cors: Record<string, string>,
  origin: string | null,
): Promise<Response> {
  if (!env.OTP_HASH_SECRET) {
    console.error("[otp] OTP_HASH_SECRET is not configured");
    return errorResponse(500, "server_misconfigured", "The service is not available right now.", cors);
  }

  const body =
    kind === "send"
      ? await parseBody(request, sendOtpSchema, cors)
      : await parseBody(request, verifyOtpSchema, cors);
  if ("error" in body) return body.error;
  const data = body.data as { productSlug: string; email: string; otp?: string };

  const ip = clientIp(request, env);
  if (!ip) return errorResponse(400, "client_ip_unavailable", "Request could not be verified.", cors);

  const record = await findProductBySlug(env.DB, data.productSlug);
  if (!record || !record.active) {
    return errorResponse(404, "product_not_found", "Product not found.", cors);
  }
  if (origin && origin !== `https://${record.product.domain}` && env.ENVIRONMENT === "production") {
    return errorResponse(403, "origin_not_permitted_for_product", "Origin is not permitted for this product.", cors);
  }

  const product: ProductRef = { id: record.product.id, name: record.product.name, sender: record.email };
  const ctx: OtpContext = {
    db: env.DB,
    secret: env.OTP_HASH_SECRET,
    ttlMinutes: clampInt(env.OTP_TTL_MINUTES, 10, 1, 60),
    maxAttempts: clampInt(env.OTP_MAX_ATTEMPTS, 5, 1, 10),
    now: (deps.now ?? (() => new Date()))(),
    emailProvider: guardStaging(env, deps.emailProvider ?? new ResendProvider(env.RESEND_API_KEY)),
  };
  const ipHash = await hashIp(env.OTP_HASH_SECRET, ip);

  if (kind === "send") {
    const r = await sendOtp(ctx, product, data.email, ipHash);
    if (r.ok) {
      const out: SendOtpResponse = { ok: true, expiresInSeconds: r.expiresInSeconds, resendAfterSeconds: r.resendAfterSeconds };
      return json(out, cors);
    }
    if (r.code === "email_delivery_failed") {
      return errorResponse(502, r.code, OTP_MESSAGES[r.code], cors);
    }
    return errorResponse(429, r.code, OTP_MESSAGES[r.code], retryHeaders(cors, r.retryAfterSeconds), {
      retryAfterSeconds: r.retryAfterSeconds,
    });
  }

  const r = await verifyOtp(ctx, product, data.email, data.otp ?? "", ipHash);
  if (r.ok) {
    const out: VerifyOtpResponse = {
      verified: true,
      verificationToken: r.verificationToken,
      expiresInSeconds: r.expiresInSeconds,
    };
    return json(out, cors);
  }
  switch (r.code) {
    case "otp_invalid":
      return errorResponse(400, r.code, OTP_MESSAGES[r.code], cors, {
        ...(r.attemptsRemaining === undefined ? {} : { attemptsRemaining: r.attemptsRemaining }),
      });
    case "otp_expired":
      return errorResponse(410, r.code, OTP_MESSAGES[r.code], cors);
    case "otp_attempts_exceeded":
      return errorResponse(429, r.code, OTP_MESSAGES[r.code], cors);
    case "rate_limited":
      return errorResponse(429, r.code, OTP_MESSAGES[r.code], retryHeaders(cors, r.retryAfterSeconds), {
        retryAfterSeconds: r.retryAfterSeconds,
      });
  }
}

function failureResponse(f: Failure, cors: Record<string, string>): Response {
  const headers = f.retryAfterSeconds ? retryHeaders(cors, f.retryAfterSeconds) : cors;
  return errorResponse(f.status, f.code, f.message, headers, f.details);
}

/** Checks shared by the payment routes: hash secret, body schema, client IP. Product and origin checks are per route. */
async function paymentPrelude<T>(
  request: Request,
  env: Env,
  schema: ZodType<T>,
  cors: Record<string, string>,
): Promise<{ data: T; ipHash: string } | { error: Response }> {
  if (!env.OTP_HASH_SECRET) {
    console.error("[payments] OTP_HASH_SECRET is not configured");
    return { error: errorResponse(500, "server_misconfigured", "The service is not available right now.", cors) };
  }
  const body = await parseBody(request, schema, cors);
  if ("error" in body) return body;
  const ip = clientIp(request, env);
  if (!ip) return { error: errorResponse(400, "client_ip_unavailable", "Request could not be verified.", cors) };
  return { data: body.data, ipHash: await hashIpFor(env.OTP_HASH_SECRET, ip) };
}

function orderContext(env: Env, deps: Deps): OrderContext | null {
  // Test Mode anywhere, Live Mode only on the production Worker with a live key. Anything else is refused before a request can reach Razorpay.
  const creds = resolveRazorpayCredentials(env, { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET });
  if (!creds) return null;
  return {
    db: env.DB,
    secret: env.OTP_HASH_SECRET,
    now: (deps.now ?? (() => new Date()))(),
    razorpay: deps.razorpay ?? createRazorpayClient(creds),
    keyId: creds.keyId,
  };
}

async function handleCreateOrder(request: Request, env: Env, deps: Deps, cors: Record<string, string>, origin: string | null): Promise<Response> {
  const pre = await paymentPrelude(request, env, createOrderSchema, cors);
  if ("error" in pre) return pre.error;
  const data = pre.data;

  const record = await findProductBySlug(env.DB, data.productSlug);
  if (!record || !record.active) return errorResponse(404, "product_not_found", "Product not found.", cors);
  if (origin && origin !== `https://${record.product.domain}` && env.ENVIRONMENT === "production") {
    return errorResponse(403, "origin_not_permitted_for_product", "Origin is not permitted for this product.", cors);
  }
  // Consent is enforced here, independent of whatever the checkout page showed.
  if (data.acceptedTerms !== true) {
    return errorResponse(400, "terms_not_accepted", "Please accept the terms and refund policy to continue.", cors);
  }
  const ctx = orderContext(env, deps);
  if (!ctx) {
    console.error("[orders] Razorpay is not configured (RAZORPAY_MODE=test with an rzp_test_ key, or RAZORPAY_MODE=live with an rzp_live_ key on production only)");
    return errorResponse(500, "server_misconfigured", "The service is not available right now.", cors);
  }
  try {
    const r = await createOrder(ctx, {
      product: record.product,
      phone: data.phone,
      email: data.email,
      idempotencyKey: data.idempotencyKey,
      origin,
      ipHash: pre.ipHash,
    });
    return r.ok ? json(r.checkout, cors) : failureResponse(r, cors);
  } catch (err) {
    console.error(`[orders] unexpected ${(err as Error)?.name ?? "error"}`);
    return errorResponse(500, "internal_error", "Something went wrong. Please try again.", cors);
  }
}

async function handlePaymentCallback(request: Request, env: Env, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const pre = await paymentPrelude(request, env, paymentCallbackSchema, cors);
  if ("error" in pre) return pre.error;
  const d = pre.data;
  try {
    const r = await recordPaymentCallback(
      { db: env.DB, now: (deps.now ?? (() => new Date()))() },
      { ...d, ipHash: pre.ipHash },
    );
    return r.ok ? json(r.result, cors) : failureResponse(r, cors);
  } catch (err) {
    console.error(`[payments] callback unexpected ${(err as Error)?.name ?? "error"}`);
    return errorResponse(500, "internal_error", "Something went wrong. Please try again.", cors);
  }
}

async function handleVerifyPayment(request: Request, env: Env, deps: Deps, cors: Record<string, string>, execCtx?: ExecutionContext): Promise<Response> {
  const pre = await paymentPrelude(request, env, verifyPaymentSchema, cors);
  if ("error" in pre) return pre.error;
  const ctx = paymentContext(env, deps);
  if (!ctx) {
    console.error("[payments] Razorpay is not configured (RAZORPAY_MODE=test with an rzp_test_ key, or RAZORPAY_MODE=live with an rzp_live_ key on production only)");
    return errorResponse(500, "server_misconfigured", "The service is not available right now.", cors);
  }
  try {
    const r = await verifyPayment(ctx, { ...pre.data, ipHash: pre.ipHash });
    if (!r.ok) return failureResponse(r, cors);
    let result = r.result;
    if (result.status === "paid") {
      nudgeOutbox(execCtx, env, deps, new URL(request.url).origin);
      // Hand the buyer the long-lived recovery token so checkout can redirect to /success/?order=<reference>&token=<orderToken>.
      const row = env.DOWNLOAD_TOKEN_SECRET
        ? await env.DB.prepare("SELECT product_slug FROM orders WHERE order_reference = ?").bind(result.orderReference).first<{ product_slug: string }>()
        : null;
      if (row) result = { ...result, orderToken: await signRecoveryToken(env.DOWNLOAD_TOKEN_SECRET, result.orderReference, row.product_slug) };
    }
    return new Response(JSON.stringify(result), { status: r.httpStatus, headers: { "Content-Type": "application/json", ...cors } });
  } catch (err) {
    console.error(`[payments] verify unexpected ${(err as Error)?.name ?? "error"}`);
    return errorResponse(500, "internal_error", "Something went wrong. Please try again.", cors);
  }
}

function paymentContext(env: Env, deps: Deps): PaymentContext | null {
  const creds = resolveRazorpayCredentials(env, { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET });
  if (!creds) return null;
  return {
    db: env.DB,
    now: (deps.now ?? (() => new Date()))(),
    razorpay: deps.razorpay ?? createRazorpayClient(creds),
    keySecret: creds.keySecret,
  };
}

/** Local dev only: FULFILMENT_EMAIL_MODE=dryrun accepts the message without calling Resend. Production can never use it. */
function confirmationProvider(env: Env, deps: Deps): ConfirmationEmailProvider {
  if (deps.confirmationEmail) return guardStaging(env, deps.confirmationEmail);
  if (env.FULFILMENT_EMAIL_MODE === "dryrun" && env.ENVIRONMENT === "development") return new DryRunConfirmationProvider();
  return guardStaging(env, new ResendProvider(env.RESEND_API_KEY));
}

/** On staging every outgoing email goes through the recipient allowlist (fail closed). Other environments are unchanged. */
function guardStaging<T extends EmailProvider | ConfirmationEmailProvider>(env: Env, provider: T): T {
  return env.ENVIRONMENT === "staging" ? (new AllowlistedEmailProvider(provider as never, env.STAGING_EMAIL_ALLOWLIST) as unknown as T) : provider;
}

/**
 * The API's own public origin. Configured (PUBLIC_API_BASE_URL). Outside production a request's origin is an acceptable
 * fallback for local use. In production a missing value means no link is generated, so no request header can steer a link.
 */
function publicBase(env: Env, requestOrigin: string | null): string {
  if (env.PUBLIC_API_BASE_URL && !/REPLACE/i.test(env.PUBLIC_API_BASE_URL)) return env.PUBLIC_API_BASE_URL;
  return env.ENVIRONMENT === "production" ? "" : (requestOrigin ?? "");
}

function fulfilmentContext(env: Env, deps: Deps, requestOrigin: string | null = null): FulfilmentContext | null {
  if (!env.DOWNLOAD_TOKEN_SECRET) {
    console.error("[fulfilment] DOWNLOAD_TOKEN_SECRET is not configured");
    return null;
  }
  return {
    db: env.DB,
    files: env.FILES,
    email: confirmationProvider(env, deps),
    tokenSecret: env.DOWNLOAD_TOKEN_SECRET,
    now: deps.now ?? (() => new Date()),
    config: { ...fulfilmentConfigFromEnv(env), apiBaseUrl: publicBase(env, requestOrigin) },
    owner: "worker",
  };
}

/**
 * Starts an outbox run without making the caller wait for it. Used after a payment is confirmed and when a status is read,
 * so downloads and the email do not wait for the next scheduled run. It is the same claim-by-lease path the scheduler uses,
 * so any number of these cannot process a job twice. The webhook response is never held up by an email.
 */
function nudgeOutbox(execCtx: ExecutionContext | undefined, env: Env, deps: Deps, requestOrigin: string | null, orderId?: string): void {
  if (!execCtx) return;
  const ctx = fulfilmentContext(env, deps, requestOrigin);
  if (!ctx) return;
  execCtx.waitUntil(
    processFulfilmentJobs(ctx, { orderId, limit: 3 }).then(
      () => undefined,
      (err: unknown) => console.error(`[fulfilment] nudge failed ${(err as Error)?.name ?? "error"}`),
    ),
  );
}

async function handleOrderStatus(
  request: Request,
  env: Env,
  deps: Deps,
  cors: Record<string, string>,
  orderReference: string,
  execCtx: ExecutionContext | undefined,
): Promise<Response> {
  if (!env.OTP_HASH_SECRET) {
    console.error("[status] OTP_HASH_SECRET is not configured");
    return errorResponse(500, "server_misconfigured", "The service is not available right now.", cors);
  }
  const ip = clientIp(request, env);
  if (!ip) return errorResponse(400, "client_ip_unavailable", "Request could not be verified.", cors);
  const origin = new URL(request.url).origin;
  // A 64-hex status token, or a recovery token `v1.<expiry>.<64 hex>`.
  const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;

  try {
    const r = await getOrderStatus(
      {
        db: env.DB,
        secret: env.OTP_HASH_SECRET,
        tokenSecret: env.DOWNLOAD_TOKEN_SECRET ?? "",
        now: (deps.now ?? (() => new Date()))(),
        ipHash: await hashIpFor(env.OTP_HASH_SECRET, ip),
        apiBaseUrl: publicBase(env, origin),
        downloadTtlHours: fulfilmentConfigFromEnv(env).ttlHours,
        maxDownloads: fulfilmentConfigFromEnv(env).maxDownloads,
      },
      orderReference,
      bearer,
    );
    const noStore = { ...cors, "Cache-Control": "no-store" };
    if (!r.ok) {
      if (r.status === 429) return errorResponse(429, r.code, "Too many requests. Please try again later.", retryHeaders(noStore, r.retryAfterSeconds ?? 60));
      return errorResponse(404, r.code, "Order not found.", noStore);
    }
    if (r.outboxActive) nudgeOutbox(execCtx, env, deps, origin, r.orderId);
    return new Response(JSON.stringify(r.body), { status: 200, headers: { "Content-Type": "application/json", ...noStore } });
  } catch (err) {
    console.error(`[status] unexpected ${(err as Error)?.name ?? "error"}`);
    return errorResponse(500, "internal_error", "Something went wrong. Please try again.", cors);
  }
}

async function handleDownloadRoute(request: Request, env: Env, deps: Deps, cors: Record<string, string>, token: string, assetSlug: string): Promise<Response> {
  if (!env.OTP_HASH_SECRET || !env.DOWNLOAD_TOKEN_SECRET) {
    console.error("[download] OTP_HASH_SECRET or DOWNLOAD_TOKEN_SECRET is not configured");
    return errorResponse(500, "server_misconfigured", "The service is not available right now.", cors);
  }
  const ip = clientIp(request, env);
  if (!ip) return errorResponse(400, "client_ip_unavailable", "Request could not be verified.", cors);
  try {
    return await handleDownload(
      {
        db: env.DB,
        files: env.FILES,
        tokenSecret: env.DOWNLOAD_TOKEN_SECRET,
        now: (deps.now ?? (() => new Date()))(),
        ipHash: await hashIpFor(env.OTP_HASH_SECRET, ip),
        cors,
      },
      token,
      assetSlug,
    );
  } catch (err) {
    console.error(`[download] unexpected ${(err as Error)?.name ?? "error"}`);
    return errorResponse(500, "internal_error", "Something went wrong. Please try again.", { ...cors, "Cache-Control": "private, no-store" });
  }
}

async function handleWebhook(request: Request, env: Env, deps: Deps, execCtx?: ExecutionContext): Promise<Response> {
  // Webhook delivery is not a browser request, so there is no CORS and no Origin check. Same mode rule as orders and payments:
  // Test Mode anywhere, Live Mode only on production with a live key configured.
  const headers = { "Content-Type": "application/json" };
  const modeOk = env.RAZORPAY_MODE === "test" || resolveRazorpayCredentials(env, { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET }) !== null;
  if (!modeOk) {
    console.error("[webhook] RAZORPAY_MODE must be test, or live on production with an rzp_live_ key");
    return new Response(JSON.stringify({ error: { code: "server_misconfigured", message: "The service is not available right now." } }), { status: 500, headers });
  }
  const r = await handleRazorpayWebhook(
    {
      db: env.DB,
      now: (deps.now ?? (() => new Date()))(),
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
      keySecret: env.RAZORPAY_KEY_SECRET,
    },
    request,
  );
  // Acknowledge first. Fulfilment (token, email) runs after the response, never before it.
  if (r.status === 200 && r.body.status === "processed") nudgeOutbox(execCtx, env, deps, new URL(request.url).origin);
  return new Response(JSON.stringify(r.body), { status: r.status, headers });
}

export interface Handler {
  fetch(request: Request, env: Env, execCtx?: ExecutionContext): Promise<Response>;
  /** Cron Trigger entry point. Not reachable over HTTP. */
  scheduled(controller: ScheduledController, env: Env): Promise<void>;
}

export function createWorker(deps: Deps = {}): Handler {
  return {
    async fetch(request: Request, env: Env, execCtx?: ExecutionContext): Promise<Response> {
      const url = new URL(request.url);
      const cors = await corsHeaders(request, env);
      const origin = request.headers.get("Origin");

      // Browser requests from unregistered origins are rejected. Razorpay webhooks send no Origin.
      // This is a browser-side guard only. Real protection is the server-side validation and limits below.
      if (origin && !cors["Access-Control-Allow-Origin"]) {
        return errorResponse(403, "origin_not_allowed", "Origin is not registered.", cors);
      }
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: cors });
      }

      const productMatch = url.pathname.match(/^\/v1\/products\/([a-z0-9-]+)$/);
      if (request.method === "GET" && productMatch) {
        const record = await findProductBySlug(env.DB, productMatch[1]);
        if (!record || !record.active) {
          return errorResponse(404, "product_not_found", "Product not found.", cors);
        }
        const product = record.product;
        if (origin && origin !== `https://${product.domain}` && env.ENVIRONMENT === "production") {
          return errorResponse(403, "origin_not_permitted_for_product", "Origin is not permitted for this product.", cors);
        }
        return json(product, cors);
      }

      if (request.method === "POST" && url.pathname === "/v1/email/send-otp") {
        return handleOtp("send", request, env, deps, cors, origin);
      }
      if (request.method === "POST" && url.pathname === "/v1/email/verify-otp") {
        return handleOtp("verify", request, env, deps, cors, origin);
      }

      if (request.method === "POST" && url.pathname === "/v1/orders") {
        return handleCreateOrder(request, env, deps, cors, origin);
      }
      if (request.method === "POST" && url.pathname === "/v1/payments/callback") {
        return handlePaymentCallback(request, env, deps, cors);
      }

      if (request.method === "POST" && url.pathname === "/v1/payments/verify") {
        return handleVerifyPayment(request, env, deps, cors, execCtx);
      }
      if (request.method === "POST" && url.pathname === "/v1/webhooks/razorpay") {
        return handleWebhook(request, env, deps, execCtx);
      }

      const statusMatch = request.method === "GET" ? url.pathname.match(/^\/v1\/orders\/([^/]+)\/status$/) : null;
      if (statusMatch) return handleOrderStatus(request, env, deps, cors, statusMatch[1], execCtx);

      const downloadMatch = request.method === "GET" ? url.pathname.match(/^\/v1\/download\/([^/]+)\/([^/]+)$/) : null;
      if (downloadMatch) return handleDownloadRoute(request, env, deps, cors, downloadMatch[1], downloadMatch[2]);

      return errorResponse(404, "not_found", "Route not found.", cors);
    },

    /** Reconciles pending orders against Razorpay. Runs only from the Cron Trigger; there is no HTTP route for it. */
    async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
      // Two independent jobs: a failure in one must not stop the other.
      const ctx = paymentContext(env, deps);
      if (!ctx) {
        console.error("[reconcile] skipped: Razorpay is not configured for Test Mode");
      } else {
        try {
          const s = await reconcilePendingOrders(ctx);
          console.log(`[reconcile] examined=${s.examined} paid=${s.paid} pending=${s.stillPending} failed=${s.failed} rejected=${s.rejected.length} gatewayErrors=${s.gatewayErrors}`);
        } catch (err) {
          console.error(`[reconcile] failed ${(err as Error)?.name ?? "error"}`);
        }
      }
      const fctx = fulfilmentContext(env, deps);
      if (!fctx) return;
      try {
        const f = await processFulfilmentJobs(fctx);
        console.log(`[fulfilment] claimed=${f.claimed} sent=${f.sent} retry=${f.retry} failed=${f.failed} cancelled=${f.cancelled}`);
      } catch (err) {
        console.error(`[fulfilment] run failed ${(err as Error)?.name ?? "error"}`);
      }
    },
  };
}

export default createWorker() satisfies ExportedHandler<Env>;