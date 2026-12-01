/**
 * Low-level Resend HTTP client plus failure classification.
 *
 * Plain TypeScript with no imports so both the Worker and the local diagnostic script
 * (scripts/diagnose-resend.mjs, run with --experimental-strip-types) can use the same logic.
 *
 * Safety: nothing here returns or logs the API key, the Authorization header, an OTP or a full message
 * body. Provider messages are redacted (email addresses, key-shaped strings, six-digit runs) first.
 */

export type FailureKind =
  | "missing_api_key"
  | "invalid_api_key"
  | "unverified_domain"
  | "invalid_sender"
  | "invalid_payload"
  | "provider_rate_limited"
  | "provider_server_error"
  | "provider_rejected"
  | "timeout"
  | "network"
  | "unexpected";

export interface FailureDetail {
  kind: FailureKind;
  /** Actual HTTP status from Resend, or null if no response was received. */
  status: number | null;
  /** Resend's error name, e.g. "validation_error". */
  providerName: string | null;
  /** Resend's error message after redaction. */
  providerMessage: string | null;
  /** Correlation id from the response headers, if Resend or Cloudflare provided one. */
  requestId: string | null;
  /** JS error name when no HTTP response arrived (TimeoutError, TypeError, ...). */
  errorName: string | null;
  /** Underlying cause code or message for network errors, redacted. */
  cause: string | null;
}

export type CallOutcome =
  | { ok: true; status: number; body: Record<string, unknown>; requestId: string | null }
  | { ok: false; failure: FailureDetail };

/** Removes anything that could identify a customer or grant access. */
export function redact(text: string, extraSecrets: string[] = []): string {
  let out = text;
  for (const s of extraSecrets) if (s) out = out.split(s).join("[redacted]");
  return out
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\bre_[A-Za-z0-9_]{8,}\b/g, "[key]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\b\d{6}\b/g, "[6-digits]")
    .slice(0, 240);
}

export function classifyResponse(status: number, name: string | null, message: string | null): FailureKind {
  const n = (name ?? "").toLowerCase();
  const m = (message ?? "").toLowerCase();

  if (n === "missing_api_key") return "missing_api_key";
  if (n === "invalid_api_key" || n === "restricted_api_key" || status === 401) return "invalid_api_key";
  if (n === "invalid_from_address") return "invalid_sender";
  // Resend answers 403 validation_error for an unverified domain and for "testing mode" sends.
  if (/not verified|verify (your|a) domain|domain is not|only send testing emails/.test(m)) return "unverified_domain";
  if (status === 429 || /rate_limit|quota/.test(n)) return "provider_rate_limited";
  if (/\bfrom\b.*(invalid|format)|invalid.*\bfrom\b/.test(m)) return "invalid_sender";
  if (status === 400 || status === 422 || /validation|invalid_parameter|missing_required|invalid_(to|access)/.test(n)) {
    return "invalid_payload";
  }
  if (n === "invalid_api_key" || status === 403) return "invalid_api_key";
  if (status >= 500) return "provider_server_error";
  return "provider_rejected";
}

/** Separates a timeout from a connection failure from a bug in our own code. */
export function classifyException(err: unknown): { kind: FailureKind; errorName: string; cause: string | null } {
  const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  const name = e?.name ?? "Error";
  const message = e?.message ?? "";
  const cause = e?.cause?.code ?? e?.cause?.message ?? null;
  if (name === "TimeoutError" || name === "AbortError") return { kind: "timeout", errorName: name, cause };
  if (/network|connection|fetch failed|dns|econn|enotfound|etimedout|tls|ssl|certificate|socket/i.test(message + " " + (cause ?? ""))) {
    return { kind: "network", errorName: name, cause: cause ? redact(cause) : redact(message) };
  }
  // Anything else (for example "Illegal invocation") is our bug, not a network or Resend problem.
  return { kind: "unexpected", errorName: name, cause: redact(message) };
}

export interface ResendRequest {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  timeoutMs?: number;
  /** Extra request headers, for example Idempotency-Key. Never Authorization or Content-Type. */
  headers?: Record<string, string>;
}

/**
 * Calls Resend. `fetchFn` must be invoked as a free function: in Workers, calling the global
 * `fetch` as a method of another object throws "Illegal invocation".
 */
export async function resendCall(
  fetchFn: typeof fetch,
  apiKey: string | undefined,
  req: ResendRequest,
): Promise<CallOutcome> {
  if (!apiKey) {
    return {
      ok: false,
      failure: { kind: "missing_api_key", status: null, providerName: null, providerMessage: "RESEND_API_KEY is not set", requestId: null, errorName: null, cause: null },
    };
  }
  let res: Response;
  try {
    res = await fetchFn(`https://api.resend.com${req.path}`, {
      method: req.method,
      headers: { ...req.headers, Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: AbortSignal.timeout(req.timeoutMs ?? 8000),
    });
  } catch (err) {
    const c = classifyException(err);
    return {
      ok: false,
      failure: { kind: c.kind, status: null, providerName: null, providerMessage: null, requestId: null, errorName: c.errorName, cause: c.cause },
    };
  }

  const requestId = res.headers.get("x-request-id") ?? res.headers.get("cf-ray");
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON body: keep the empty object.
  }
  if (res.ok) return { ok: true, status: res.status, body, requestId };

  const name = typeof body.name === "string" ? body.name : null;
  const message = typeof body.message === "string" ? redact(body.message, [apiKey]) : null;
  return {
    ok: false,
    failure: {
      kind: classifyResponse(res.status, name, message),
      status: res.status,
      providerName: name,
      providerMessage: message,
      requestId,
      errorName: null,
      cause: null,
    },
  };
}

/** One-line, safe summary for logs and the delivery log table. */
export function summarize(f: FailureDetail): string {
  const parts = [`kind=${f.kind}`];
  if (f.status !== null) parts.push(`http=${f.status}`);
  if (f.providerName) parts.push(`name=${f.providerName}`);
  if (f.errorName) parts.push(`error=${f.errorName}`);
  if (f.cause) parts.push(`cause=${f.cause}`);
  if (f.requestId) parts.push(`request_id=${f.requestId}`);
  if (f.providerMessage) parts.push(`message="${f.providerMessage}"`);
  return parts.join(" ").slice(0, 400);
}
