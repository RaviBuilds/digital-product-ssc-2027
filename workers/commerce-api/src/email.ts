/**
 * Email provider abstraction. Production and manual local testing use ResendProvider.
 * Automated tests inject a fake provider, so no DNS, API key or network is needed.
 */

import { resendCall, summarize, type FailureDetail } from "./resendClient";

export interface OtpEmail {
  to: string;
  from: string;
  replyTo: string;
  otp: string;
  ttlMinutes: number;
}

export interface SentEmail {
  messageId: string | null;
}

export interface EmailProvider {
  sendOtp(email: OtpEmail): Promise<SentEmail>;
}

export interface ConfirmationAttachment {
  filename: string;
  /** Base64 content, as Resend's `attachments[].content` expects. */
  contentBase64: string;
}

export interface ConfirmationEmail {
  to: string;
  from: string;
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  attachments: ConfirmationAttachment[];
  /**
   * Sent as Resend's Idempotency-Key header. Resend remembers a key for 24 hours and returns the original result for a
   * repeat with the same payload, so a retry after an ambiguous timeout does not send a second email in that window.
   */
  idempotencyKey: string;
}

/** Sends the purchase confirmation (Phase 2D). Separate from EmailProvider so existing OTP fakes stay valid. */
export interface ConfirmationEmailProvider {
  sendConfirmation(email: ConfirmationEmail): Promise<SentEmail>;
}

/**
 * Thrown when the provider rejects or cannot be reached. `detail` is already redacted. It never carries
 * the OTP, the API key or an Authorization header, and it is never sent to customers.
 */
export class EmailDeliveryError extends Error {
  readonly status: number | null;
  constructor(
    message: string,
    readonly detail: FailureDetail | null = null,
  ) {
    super(message);
    this.name = "EmailDeliveryError";
    this.status = detail?.status ?? null;
  }
}
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function otpSubject(): string {
  return "तुमचा PHIXL verification code";
}

export function otpText(otp: string, ttlMinutes: number): string {
  return [
    "नमस्कार,",
    "",
    "तुमच्या ईमेलची खात्री करण्यासाठी हा कोड वापरा:",
    "",
    otp,
    "",
    `हा कोड ${ttlMinutes} मिनिटांसाठी वैध आहे. हा कोड इतर कोणाशीही शेअर करू नका.`,
    "",
    "तुम्ही हा कोड मागितला नसेल, तर या ईमेलकडे दुर्लक्ष करा.",
    "",
    "PHIXL",
  ].join("\n");
}

export function otpHtml(otp: string, ttlMinutes: number): string {
  return `<!doctype html>
<html lang="mr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:'Noto Sans Devanagari','Mukta',Arial,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:8px;padding:24px;">
      <tr><td style="font-size:16px;line-height:1.6;">
        <p style="margin:0 0 12px;">नमस्कार,</p>
        <p style="margin:0 0 16px;">तुमच्या ईमेलची खात्री करण्यासाठी हा कोड वापरा:</p>
        <p style="margin:0 0 16px;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;font-family:Consolas,Menlo,monospace;">${escapeHtml(otp)}</p>
        <p style="margin:0 0 12px;">हा कोड ${ttlMinutes} मिनिटांसाठी वैध आहे. हा कोड इतर कोणाशीही शेअर करू नका.</p>
        <p style="margin:0 0 12px;color:#6b7280;font-size:14px;">तुम्ही हा कोड मागितला नसेल, तर या ईमेलकडे दुर्लक्ष करा.</p>
        <p style="margin:16px 0 0;color:#6b7280;font-size:14px;">PHIXL</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

/** Free-function wrapper: calling the global `fetch` as an object method throws "Illegal invocation" in Workers. */
const globalFetch: typeof fetch = (input, init) => fetch(input, init);

export class ResendProvider implements EmailProvider, ConfirmationEmailProvider {
  constructor(
    private readonly apiKey: string | undefined,
    private readonly fetchFn: typeof fetch = globalFetch,
  ) {}

  async sendConfirmation(email: ConfirmationEmail): Promise<SentEmail> {
    const outcome = await resendCall(this.fetchFn, this.apiKey, {
      method: "POST",
      path: "/emails",
      headers: { "Idempotency-Key": email.idempotencyKey },
      // Attachments make the request large, so allow more than the OTP default.
      timeoutMs: email.attachments.length > 0 ? 30_000 : 15_000,
      body: {
        from: `PHIXL <${email.from}>`,
        to: [email.to],
        reply_to: email.replyTo,
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.attachments.length > 0
          ? { attachments: email.attachments.map((a) => ({ filename: a.filename, content: a.contentBase64 })) }
          : {}),
      },
    });
    if (!outcome.ok) {
      throw new EmailDeliveryError(`Resend email failed: ${summarize(outcome.failure)}`, outcome.failure);
    }
    return { messageId: typeof outcome.body.id === "string" ? outcome.body.id : null };
  }

  async sendOtp(email: OtpEmail): Promise<SentEmail> {
    const outcome = await resendCall(this.fetchFn, this.apiKey, {
      method: "POST",
      path: "/emails",
      body: {
        from: `PHIXL <${email.from}>`,
        to: [email.to],
        reply_to: email.replyTo,
        subject: otpSubject(),
        html: otpHtml(email.otp, email.ttlMinutes),
        text: otpText(email.otp, email.ttlMinutes),
      },
    });
    if (!outcome.ok) {
      throw new EmailDeliveryError(`Resend email failed: ${summarize(outcome.failure)}`, outcome.failure);
    }
    return { messageId: typeof outcome.body.id === "string" ? outcome.body.id : null };
  }
}
/** Parses a comma/space/semicolon separated list into normalised, de-duplicated lower-case addresses. */
export function parseEmailAllowlist(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes("@")),
  );
}

function notAllowlisted(): EmailDeliveryError {
  // kind "provider_rejected" is classified as a PERMANENT failure by the outbox, so a blocked recipient is never retried.
  return new EmailDeliveryError("Recipient is not on the staging email allowlist", {
    kind: "provider_rejected",
    status: null,
    providerName: "recipient_not_allowlisted",
    providerMessage: null,
    requestId: null,
    errorName: null,
    cause: null,
  });
}

/**
 * Staging safety net, enforced by the Worker itself. Wraps the real provider and refuses to send to any address that is not
 * on STAGING_EMAIL_ALLOWLIST. An empty or missing list blocks every send (fail closed). Applied to OTP and fulfilment mail.
 */
export class AllowlistedEmailProvider implements EmailProvider, ConfirmationEmailProvider {
  private readonly allowed: Set<string>;
  constructor(
    private readonly inner: Partial<EmailProvider & ConfirmationEmailProvider>,
    allowlistRaw: string | undefined,
  ) {
    this.allowed = parseEmailAllowlist(allowlistRaw);
  }
  private check(to: string): void {
    if (!this.allowed.has(to.trim().toLowerCase())) {
      console.warn("[email:allowlist] blocked a send to a recipient that is not on the staging allowlist");
      throw notAllowlisted();
    }
  }
  async sendOtp(email: OtpEmail): Promise<SentEmail> {
    this.check(email.to);
    if (!this.inner.sendOtp) throw new Error("provider cannot send OTP");
    return this.inner.sendOtp(email);
  }
  async sendConfirmation(email: ConfirmationEmail): Promise<SentEmail> {
    this.check(email.to);
    if (!this.inner.sendConfirmation) throw new Error("provider cannot send confirmations");
    return this.inner.sendConfirmation(email);
  }
}

/**
 * Local development only: accepts the message without contacting Resend. It records nothing but sizes, so it cannot leak
 * a customer address or a download link. Selected by FULFILMENT_EMAIL_MODE=dryrun, and only when ENVIRONMENT=development.
 */
export class DryRunConfirmationProvider implements ConfirmationEmailProvider {
  async sendConfirmation(email: ConfirmationEmail): Promise<SentEmail> {
    const bytes = email.attachments.reduce((n, a) => n + a.contentBase64.length, 0);
    console.log(`[email:dryrun] accepted attachments=${email.attachments.length} attachmentBase64Bytes=${bytes}`);
    return { messageId: `dryrun_${crypto.randomUUID()}` };
  }
}
