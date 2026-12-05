/**
 * Phase 2D: the fulfilment outbox processor.
 *
 * Producer: the paid transition (paymentCore.captureStatements) inserts one fulfilment_jobs row in the SAME D1 batch that
 * marks the order paid. Verify, webhook and reconciliation all use it, so a paid order always has its job and a duplicate
 * can never add a second one (unique job_key and unique one-confirmation-per-order index).
 *
 * Consumer (this file): runs from the scheduled handler, and opportunistically right after a payment is confirmed or an
 * order's status is read. Every run claims jobs with one conditional UPDATE and a lease, so concurrent runs cannot
 * process the same job twice, and a worker that dies simply lets its lease expire.
 *
 * One attempt does, in order:
 *   1. re-check eligibility from D1 (order paid, payment captured and not refunded, product valid, release deliverable and
 *      matching the order, assets exist). A refund cancels the job. Anything else that is wrong fails it for an operator.
 *   2. confirm every purchased asset exists in private R2 (size checked when recorded).
 *   3. ensure the order's one download token. DOWNLOAD ACCESS DOES NOT DEPEND ON THE EMAIL.
 *   4. build the email, attach what fits the provider limit, link everything.
 *   5. re-check eligibility again immediately before sending (narrows the refund race), then send with an idempotency key.
 *   6. mark the job sent. A temporary error schedules a retry with exponential backoff; the order is never touched.
 *
 * An order placed WITHOUT an email (phone-only checkout, customer_email = "") has nothing to send: after the token step the job is marked
 * sent with attachment_mode 'skipped_no_email' and no provider call is made. Downloads work from the success page / recovery link.
 *
 * A 'refund_confirmation' job (one per Razorpay refund, enqueued by the refund.processed handler) skips steps 1-5: the order is
 * refunded by definition, so there is nothing to check, no token and no attachment. It reads the refund row and sends the
 * bilingual refund email with the idempotency key 'refund_confirmation:<refund id>:<epoch>'.
 */
import { signRecoveryToken } from "./recoveryToken";
import { buildConfirmationEmail, bytesToBase64, parseProductEmailConfig, planAttachments } from "./confirmationEmail";
import { buildRefundEmail } from "./refundEmail";
import { buildDownloadUrl, ensureActiveToken, TokenError } from "./downloadTokens";
import { EmailDeliveryError, type ConfirmationEmailProvider } from "./email";
import { checkEligibility, isRefundCode, type Eligibility, type ManifestAsset } from "./eligibility";
import { CLAIM_JOBS, FAIL_EXHAUSTED_JOBS, MARK_JOB_OUTCOME, MARK_JOB_SENT } from "./fulfilmentCore";

export interface FulfilmentConfig {
  ttlHours: number;
  maxDownloads: number;
  maxAttempts: number;
  retryBaseSeconds: number;
  retryMaxSeconds: number;
  leaseSeconds: number;
  emailLimitBytes: number;
  maxAttachmentRawBytes: number;
  batchSize: number;
  apiBaseUrl: string;
}

export interface FulfilmentEnv {
  DOWNLOAD_TOKEN_TTL_HOURS?: string;
  DOWNLOAD_MAX_COUNT?: string;
  FULFILMENT_MAX_ATTEMPTS?: string;
  FULFILMENT_RETRY_BASE_SECONDS?: string;
  FULFILMENT_RETRY_MAX_SECONDS?: string;
  FULFILMENT_LEASE_SECONDS?: string;
  FULFILMENT_BATCH_SIZE?: string;
  EMAIL_MAX_MESSAGE_BYTES?: string;
  EMAIL_MAX_ATTACHMENT_BYTES?: string;
  PUBLIC_API_BASE_URL?: string;
}

const clamp = (v: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function fulfilmentConfigFromEnv(env: FulfilmentEnv): FulfilmentConfig {
  return {
    ttlHours: clamp(env.DOWNLOAD_TOKEN_TTL_HOURS, 72, 1, 24 * 30),
    maxDownloads: clamp(env.DOWNLOAD_MAX_COUNT, 10, 1, 1000),
    maxAttempts: clamp(env.FULFILMENT_MAX_ATTEMPTS, 8, 1, 20),
    retryBaseSeconds: clamp(env.FULFILMENT_RETRY_BASE_SECONDS, 60, 1, 3600),
    retryMaxSeconds: clamp(env.FULFILMENT_RETRY_MAX_SECONDS, 3600, 1, 6 * 3600),
    leaseSeconds: clamp(env.FULFILMENT_LEASE_SECONDS, 120, 10, 900),
    emailLimitBytes: clamp(env.EMAIL_MAX_MESSAGE_BYTES, 40_000_000, 1_000_000, 40_000_000),
    maxAttachmentRawBytes: clamp(env.EMAIL_MAX_ATTACHMENT_BYTES, 10 * 1024 * 1024, 0, 25 * 1024 * 1024),
    batchSize: clamp(env.FULFILMENT_BATCH_SIZE, 10, 1, 25),
    apiBaseUrl: (env.PUBLIC_API_BASE_URL ?? "").trim(),
  };
}

export interface FulfilmentContext {
  db: D1Database;
  /** The private R2 bucket (binding FILES). Objects are read here and never exposed by key or URL. */
  files: R2Bucket;
  email: ConfirmationEmailProvider;
  /** DOWNLOAD_TOKEN_SECRET */
  tokenSecret: string;
  now: () => Date;
  config: FulfilmentConfig;
  /** Identifies this run in lock_owner. Not a secret. */
  owner?: string;
}

interface ClaimedJob {
  id: string;
  order_id: string;
  job_type: "order_confirmation" | "operator_resend" | "refund_confirmation";
  job_key: string;
  refund_id: string | null;
  attempts: number;
  idempotency_epoch: number;
}

export type JobOutcome = "sent" | "retry" | "failed" | "cancelled";

export interface ProcessSummary {
  claimed: number;
  sent: number;
  retry: number;
  failed: number;
  cancelled: number;
}

/** Exponential backoff: base, 2x base, 4x base ... capped. Configurable through FULFILMENT_RETRY_*. */
export function backoffSeconds(attempt: number, base: number, max: number): number {
  return Math.min(max, base * 2 ** Math.max(0, attempt - 1));
}

const safeCode = (code: string): string => code.replace(/[^a-z0-9_]/g, "_").slice(0, 64);

export async function processFulfilmentJobs(
  ctx: FulfilmentContext,
  opts: { orderId?: string; limit?: number } = {},
): Promise<ProcessSummary> {
  const { db, config } = ctx;
  const started = ctx.now();
  const nowIso = started.toISOString();
  const summary: ProcessSummary = { claimed: 0, sent: 0, retry: 0, failed: 0, cancelled: 0 };

  await db.prepare(FAIL_EXHAUSTED_JOBS).bind(nowIso, config.maxAttempts).run();

  const limit = Math.min(opts.limit ?? config.batchSize, config.batchSize);
  const lockedUntil = new Date(started.getTime() + config.leaseSeconds * 1000).toISOString();
  const claimed = await db
    .prepare(CLAIM_JOBS)
    .bind(nowIso, lockedUntil, ctx.owner ?? "worker", config.maxAttempts, opts.orderId ?? null, limit)
    .all<ClaimedJob>();

  for (const job of claimed.results) {
    summary.claimed++;
    let outcome: JobOutcome;
    try {
      outcome = await runJob(ctx, job);
    } catch (err) {
      // An unexpected error (for example D1 unavailable). Log the class only, never the message: it could carry data.
      console.error(`[fulfilment] job=${job.id} unexpected ${(err as Error)?.name ?? "error"}`);
      outcome = await settle(ctx, job, "retry", "unexpected_error");
    }
    summary[outcome]++;
  }
  return summary;
}

async function settle(ctx: FulfilmentContext, job: ClaimedJob, kind: "retry" | "failed" | "cancelled", code: string): Promise<JobOutcome> {
  const now = ctx.now();
  let status: JobOutcome = kind;
  if (kind === "retry" && job.attempts >= ctx.config.maxAttempts) status = "failed";
  const next = new Date(now.getTime() + (status === "retry" ? backoffSeconds(job.attempts, ctx.config.retryBaseSeconds, ctx.config.retryMaxSeconds) * 1000 : 0)).toISOString();
  await ctx.db.prepare(MARK_JOB_OUTCOME).bind(job.id, status, safeCode(code), next, now.toISOString()).run();
  console.log(`[fulfilment] job=${job.id} type=${job.job_type} attempt=${job.attempts} outcome=${status} code=${safeCode(code)}`);
  return status;
}

type EmailFailure = { kind: "retry" | "failed"; code: string };

/** Maps a provider failure to retry or permanent failure. Timeouts and network errors are ambiguous: the provider may have accepted the request. */
export function classifyEmailFailure(err: unknown): EmailFailure {
  if (!(err instanceof EmailDeliveryError) || !err.detail) return { kind: "retry", code: "email_unexpected" };
  const d = err.detail;
  if (d.providerName === "concurrent_idempotent_requests") return { kind: "retry", code: "email_concurrent_request" };
  if (d.providerName === "invalid_idempotent_request" || d.providerName === "invalid_idempotency_key") return { kind: "failed", code: "email_idempotency_conflict" };
  switch (d.kind) {
    case "timeout":
    case "network":
    case "provider_server_error":
    case "provider_rate_limited":
      return { kind: "retry", code: `email_${d.kind}` };
    case "missing_api_key":
    case "invalid_api_key":
    case "unverified_domain":
    case "invalid_sender":
      // Configuration problems an operator can fix. Retried with backoff; if still failing the job becomes failed.
      return { kind: "retry", code: `email_config_${d.kind}` };
    default:
      return { kind: "failed", code: `email_${d.kind}` };
  }
}

const ineligible = (e: Extract<Eligibility, { ok: false }>): { kind: "cancelled" | "failed"; code: string } =>
  isRefundCode(e.code) ? { kind: "cancelled", code: e.code } : { kind: "failed", code: `ineligible_${e.code}` };

interface RefundJobRow {
  refund_id: string;
  amount_paise: number;
  currency: string;
  order_reference: string;
  customer_email: string | null;
  order_status: string;
  product_name: string;
  config_json: string;
}

/** Marks a job done without calling the email provider, for an order that has no email address. */
async function skipNoEmail(ctx: FulfilmentContext, job: ClaimedJob): Promise<JobOutcome> {
  await ctx.db.prepare(MARK_JOB_SENT).bind(job.id, null, "skipped_no_email", ctx.now().toISOString()).run();
  console.log(`[fulfilment] job=${job.id} type=${job.job_type} attempt=${job.attempts} outcome=sent mode=skipped_no_email`);
  return "sent";
}

async function runRefundJob(ctx: FulfilmentContext, job: ClaimedJob): Promise<JobOutcome> {
  const row = job.refund_id
    ? await ctx.db
        .prepare(
          `SELECT r.razorpay_refund_id AS refund_id, r.amount_paise, r.currency, o.order_reference, o.customer_email, o.status AS order_status,
                  p.name AS product_name, p.config_json
           FROM refunds r JOIN orders o ON o.id = r.order_id JOIN products p ON p.id = o.product_id
           WHERE r.razorpay_refund_id = ?1 AND r.order_id = ?2`,
        )
        .bind(job.refund_id, job.order_id)
        .first<RefundJobRow>()
    : null;
  if (!row) return settle(ctx, job, "failed", "refund_missing");
  // No email on the order: nothing to send. Succeed quietly.
  if (!row.customer_email?.trim()) return skipNoEmail(ctx, job);

  const cfg = parseProductEmailConfig(row.config_json, row.product_name);
  const message = buildRefundEmail({
    productName: row.product_name,
    orderReference: row.order_reference,
    refundId: row.refund_id,
    amountPaise: row.amount_paise,
    currency: row.currency,
    fullRefund: row.order_status === "refunded",
    supportEmail: cfg.supportEmail || cfg.replyTo,
  });

  let providerMessageId: string | null;
  try {
    const sent = await ctx.email.sendConfirmation({
      to: row.customer_email,
      from: cfg.fromAddress,
      replyTo: cfg.replyTo || cfg.fromAddress,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments: [],
      idempotencyKey: `${job.job_key}:${job.idempotency_epoch}`,
    });
    providerMessageId = sent.messageId;
  } catch (err) {
    const f = classifyEmailFailure(err);
    return settle(ctx, job, f.kind, f.code);
  }
  await ctx.db.prepare(MARK_JOB_SENT).bind(job.id, providerMessageId, null, ctx.now().toISOString()).run();
  console.log(`[fulfilment] job=${job.id} type=${job.job_type} attempt=${job.attempts} outcome=sent`);
  return "sent";
}

async function runJob(ctx: FulfilmentContext, job: ClaimedJob): Promise<JobOutcome> {
  if (job.job_type === "refund_confirmation") return runRefundJob(ctx, job);
  const { db, files, config } = ctx;

  // 1. Eligibility, from the database.
  const first = await checkEligibility(db, job.order_id);
  if (!first.ok) {
    const r = ineligible(first);
    return settle(ctx, job, r.kind, r.code);
  }
  // A link must point at a real origin. An unset value or the unedited REPLACE-... placeholder would put dead links in the email.
  if (!/^https?:\/\/[^\s/]+/.test(config.apiBaseUrl) || /REPLACE/i.test(config.apiBaseUrl)) return settle(ctx, job, "failed", "public_api_base_url_missing");

  // 2. Every purchased asset must exist in private R2 (and match the recorded size). A missing file is usually an upload
  // still in progress, so it is retried rather than failed at once.
  const sizes = new Map<string, number>();
  for (const asset of first.assets) {
    const head = await files.head(asset.r2Key);
    if (!head) return settle(ctx, job, "retry", "asset_missing");
    if (asset.sizeBytes !== null && head.size !== asset.sizeBytes) return settle(ctx, job, "retry", "asset_size_mismatch");
    sizes.set(asset.slug, head.size);
  }

  // 3. Download access. Created here, independent of the email outcome.
  let token;
  try {
    token = await ensureActiveToken(db, ctx.tokenSecret, {
      orderId: first.order.id,
      productId: first.order.productId,
      releaseId: first.order.releaseId,
      now: ctx.now(),
      ttlHours: config.ttlHours,
      maxDownloads: config.maxDownloads,
    });
  } catch (err) {
    return settle(ctx, job, "failed", err instanceof TokenError ? err.code : "token_error");
  }
  if (token.expiresAt <= ctx.now().toISOString()) return settle(ctx, job, "failed", "token_expired");

  // 3b. A phone-only order has no email address. Downloads exist (step 3); there is simply nothing to send.
  if (!first.order.customerEmail?.trim()) return skipNoEmail(ctx, job);

  // 4. Email content. Attach the longest priority prefix that fits; link everything.
  const plan = planAttachments(
    first.assets.map((a) => ({ slug: a.slug, sizeBytes: sizes.get(a.slug) ?? 0 })),
    { providerLimitBytes: config.emailLimitBytes, maxRawBytes: config.maxAttachmentRawBytes },
  );
  const attachments: { filename: string; contentBase64: string }[] = [];
  for (const asset of first.assets.filter((a) => plan.attachSlugs.includes(a.slug))) {
    const obj = await files.get(asset.r2Key);
    if (!obj) return settle(ctx, job, "retry", "asset_missing");
    attachments.push({ filename: asset.fileName, contentBase64: bytesToBase64(new Uint8Array(await obj.arrayBuffer())) });
  }
  const cfg = parseProductEmailConfig(first.order.productConfigJson, first.order.productName);
  // The permanent recovery link (valid to 2027-03-31) on the product's own storefront domain.
  const domain = await db.prepare("SELECT domain FROM products WHERE id = ?").bind(first.order.productId).first<{ domain: string }>();
  const recoveryUrl = domain?.domain
    ? `https://${domain.domain}/success/?order=${encodeURIComponent(first.order.reference)}&token=${await signRecoveryToken(ctx.tokenSecret, first.order.reference, first.order.productSlug)}`
    : undefined;
  const message = buildConfirmationEmail({
    productName: first.order.productName,
    orderReference: first.order.reference,
    amountPaise: first.order.amountPaise,
    currency: first.order.currency,
    paidAt: first.order.paidAt,
    assets: first.assets.map((a: ManifestAsset) => ({
      slug: a.slug,
      label: a.label,
      fileName: a.fileName,
      contentType: a.contentType,
      url: buildDownloadUrl(config.apiBaseUrl, token.token, a.slug),
      attached: plan.attachSlugs.includes(a.slug),
    })),
    linksExpireAt: token.expiresAt,
    maxDownloads: token.maxDownloads,
    config: cfg,
    recoveryUrl,
  });

  // 5. Last look before the point of no return.
  const second = await checkEligibility(db, job.order_id);
  if (!second.ok) {
    const r = ineligible(second);
    return settle(ctx, job, r.kind, r.code);
  }

  let providerMessageId: string | null;
  try {
    const sent = await ctx.email.sendConfirmation({
      to: first.order.customerEmail,
      from: cfg.fromAddress,
      replyTo: cfg.replyTo || cfg.fromAddress,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments,
      idempotencyKey: `${job.job_key}:${job.idempotency_epoch}`,
    });
    providerMessageId = sent.messageId;
  } catch (err) {
    const f = classifyEmailFailure(err);
    return settle(ctx, job, f.kind, f.code);
  }

  // 6. Done. Record the provider id so a status read or an operator can see what happened.
  const nowIso = ctx.now().toISOString();
  await db.prepare(MARK_JOB_SENT).bind(job.id, providerMessageId, plan.mode, nowIso).run();
  console.log(`[fulfilment] job=${job.id} type=${job.job_type} attempt=${job.attempts} outcome=sent mode=${plan.mode}`);
  return "sent";
}
