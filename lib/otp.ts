import type { ApiErrorBody, SendOtpResponse, VerifyOtpResponse } from "@phixl/shared-types";
import { API_BASE_URL, PRODUCT_SLUG } from "@/lib/config";

export type OtpErrorCode =
  | "invalid_request"
  | "product_not_found"
  | "otp_cooldown"
  | "rate_limited"
  | "email_delivery_failed"
  | "otp_invalid"
  | "otp_expired"
  | "otp_attempts_exceeded"
  | "network"
  | "unknown";

export class OtpError extends Error {
  constructor(
    readonly code: OtpErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
    readonly attemptsRemaining?: number,
  ) {
    super(message);
  }
}

const KNOWN: ReadonlySet<string> = new Set<OtpErrorCode>([
  "invalid_request",
  "product_not_found",
  "otp_cooldown",
  "rate_limited",
  "email_delivery_failed",
  "otp_invalid",
  "otp_expired",
  "otp_attempts_exceeded",
]);

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new OtpError("network", "We could not reach the store. Check your connection and try again.");
  }
  if (res.ok) return (await res.json()) as T;

  let parsed: ApiErrorBody | null = null;
  try {
    parsed = (await res.json()) as ApiErrorBody;
  } catch {
    // fall through
  }
  const code = parsed?.error?.code ?? "";
  const details = (parsed?.error?.details ?? {}) as { retryAfterSeconds?: number; attemptsRemaining?: number };
  throw new OtpError(
    KNOWN.has(code) ? (code as OtpErrorCode) : "unknown",
    parsed?.error?.message ?? `Something went wrong (error ${res.status}). Please try again.`,
    details.retryAfterSeconds,
    details.attemptsRemaining,
  );
}

/** Asks the API to email a verification code. The code is never returned to the browser. */
export function sendOtp(email: string): Promise<SendOtpResponse> {
  return post<SendOtpResponse>("/v1/email/send-otp", { productSlug: PRODUCT_SLUG, email });
}

/** The API checks the code. `verified: true` here is the backend's answer, not a browser flag. */
export function verifyOtp(email: string, otp: string): Promise<VerifyOtpResponse> {
  return post<VerifyOtpResponse>("/v1/email/verify-otp", { productSlug: PRODUCT_SLUG, email, otp });
}
