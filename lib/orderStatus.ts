import type { ApiErrorBody, OrderStatusResponse } from "@phixl/shared-types";
import { API_BASE_URL } from "@/lib/config";

/**
 * Order status client (Phase 2D).
 *
 * The status token is a capability: whoever holds it can read this one order's status and its download links. It is
 * kept in sessionStorage (this tab only, cleared when the tab closes) and passed in an Authorization header. It is never
 * put in a query string, so it does not reach server logs, analytics or the Referer header.
 * The Razorpay payment id and signature are stored too, only so this page can ask the server to verify again if the first
 * attempt could not be completed. The signature proves nothing by itself; the server still checks with Razorpay.
 */

export interface OrderSession {
  orderReference: string;
  statusToken: string;
  /** Order amount from order creation, used only for the ad Purchase event. Absent for sessions adopted without it. */
  amountPaise?: number;
  /** Present only until the server has confirmed the payment. */
  payment?: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
}

const KEY = "phixl:order-session:v1";

// A tiny external store, so React can read the session with useSyncExternalStore (no setState inside an effect).
// `memory` is the fallback when sessionStorage is blocked, so a page view started from a checkout hand-off still works.
const listeners = new Set<() => void>();
let memory: OrderSession | null = null;
let cachedRaw: string | null | undefined;
let cachedValue: OrderSession | null = null;

function parse(raw: string | null): OrderSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as OrderSession;
    return typeof s.orderReference === "string" && typeof s.statusToken === "string" ? s : null;
  } catch {
    return null;
  }
}

export function subscribeOrderSession(callback: () => void): () => void {
  listeners.add(callback);
  return () => void listeners.delete(callback);
}

/** Stable between calls while the stored value is unchanged (useSyncExternalStore requires that). */
export function getOrderSessionSnapshot(): OrderSession | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    // blocked: fall through to memory
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedValue = parse(raw);
  }
  return cachedValue ?? memory;
}

export function saveOrderSession(s: OrderSession): void {
  memory = s;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: the in-memory copy keeps this page view working.
  }
  listeners.forEach((l) => l());
}

export function loadOrderSession(): OrderSession | null {
  return getOrderSessionSnapshot();
}

export function clearPaymentProof(): void {
  const s = loadOrderSession();
  if (s?.payment) saveOrderSession({ orderReference: s.orderReference, statusToken: s.statusToken, amountPaise: s.amountPaise });
}

/** Reads `#ref=...&t=...` (the hand-off from checkout), stores it, and removes it from the address bar. */
export function adoptFragmentSession(): void {
  if (typeof window === "undefined" || !window.location.hash) return;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const orderReference = params.get("ref");
  const statusToken = params.get("t");
  if (!orderReference || !statusToken) return;
  const existing = loadOrderSession();
  const same = existing?.orderReference === orderReference ? existing : null;
  saveOrderSession({
    orderReference,
    statusToken,
    ...(same?.amountPaise != null ? { amountPaise: same.amountPaise } : {}),
    ...(same?.payment ? { payment: same.payment } : {}),
  });
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}
export type StatusFetch =
  | { kind: "ok"; status: OrderStatusResponse }
  /** The order or token is unknown or expired. Not retryable. */
  | { kind: "gone" }
  | { kind: "busy"; retryAfterSeconds: number }
  | { kind: "error" };

export async function fetchOrderStatus(orderReference: string, statusToken: string, signal?: AbortSignal): Promise<StatusFetch> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/v1/orders/${encodeURIComponent(orderReference)}/status`, {
      headers: { Authorization: `Bearer ${statusToken}`, Accept: "application/json" },
      cache: "no-store",
      signal,
    });
  } catch {
    return { kind: "error" };
  }
  if (res.ok) return { kind: "ok", status: (await res.json()) as OrderStatusResponse };
  if (res.status === 404) return { kind: "gone" };
  if (res.status === 429) {
    const retry = Number.parseInt(res.headers.get("Retry-After") ?? "", 10);
    return { kind: "busy", retryAfterSeconds: Number.isFinite(retry) ? Math.min(Math.max(retry, 5), 120) : 30 };
  }
  await res.json().catch(() => null as ApiErrorBody | null);
  return { kind: "error" };
}

/** Poll delay: starts at the server's suggestion and grows 1.5x per poll up to a ceiling. Never below 3 seconds. */
export function nextPollDelaySeconds(serverHint: number | undefined, pollNumber: number): number {
  const base = Math.max(3, serverHint ?? 3);
  return Math.min(15, Math.round(base * 1.5 ** Math.min(pollNumber, 6)));
}

/** Stop polling after this long and ask the customer to come back or check email. */
export const MAX_POLL_SECONDS = 300;