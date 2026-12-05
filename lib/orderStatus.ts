import type { ApiErrorBody, OrderStatusResponse } from "@phixl/shared-types";
import { API_BASE_URL } from "@/lib/config";
import { HANDOFF_KEY } from "@/lib/handoff";
import { getSavedOrderSnapshot } from "@/lib/savedOrder";

/**
 * Order status client (Phase 2D).
 *
 * The token is a capability: whoever holds it can read this one order's status and its download links. It is either the 24 hour
 * status token from order creation, or the long-lived recovery token (valid to 2027-03-31) from the permanent link
 * /success/?order=<ref>&token=<recovery token>. It is kept in sessionStorage (this tab only) and passed in an Authorization header.
 * The permanent link carries the recovery token in its query string on purpose (the buyer saves that link). To keep it out of
 * analytics and Referer headers, an inline script in the page head (see lib/handoff.ts) moves it into sessionStorage and removes it
 * from the address bar before any tag loads; adoptHandoffSession() below picks it up.
 * The Razorpay payment id and signature are stored too, only so this page can ask the server to verify again if the first
 * attempt could not be completed. The signature proves nothing by itself; the server still checks with Razorpay.
 */

export interface OrderSession {
  orderReference: string;
  /** The bearer token: the 24 hour status token, or the long-lived recovery token. */
  statusToken: string;
  /** Order amount from order creation, used only for the ad Purchase event. Absent for sessions adopted without it. */
  amountPaise?: number;
  /** True only when this tab just completed the purchase at checkout. A revisit (saved link, restored order) is never fresh, so it never sends a Purchase ad event. */
  fresh?: boolean;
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
  if (s?.payment) saveOrderSession({ orderReference: s.orderReference, statusToken: s.statusToken, amountPaise: s.amountPaise, fresh: s.fresh });
}

/** True once the first adoption pass has run, so the page does not flash "no order found" before it has looked in every place. */
let adoptionDone = false;
const adoptionListeners = new Set<() => void>();
export const subscribeAdoption = (cb: () => void): (() => void) => {
  adoptionListeners.add(cb);
  return () => void adoptionListeners.delete(cb);
};
export const getAdoptionSnapshot = (): boolean => adoptionDone;

const REF = /^PHX-[0-9A-Z]{20}$/;
const BEARER = /^[A-Za-z0-9_.-]{20,200}$/;

function mergeSession(orderReference: string, statusToken: string): void {
  const existing = loadOrderSession();
  const same = existing?.orderReference === orderReference ? existing : null;
  saveOrderSession({
    orderReference,
    statusToken,
    ...(same?.amountPaise != null ? { amountPaise: same.amountPaise } : {}),
    ...(same?.fresh ? { fresh: true } : {}),
    ...(same?.payment ? { payment: same.payment } : {}),
  });
}

/**
 * The permanent link /success/?order=<ref>&token=<recovery token>. The inline head script has normally already moved it into
 * sessionStorage and cleaned the address bar; this also handles the query string directly (client-side navigation, or the script
 * not having run) and cleans it. Returns true when a link was adopted.
 */
export function adoptHandoffSession(): boolean {
  if (typeof window === "undefined") return false;
  let orderReference: string | null = null;
  let token: string | null = null;
  try {
    const raw = window.sessionStorage.getItem(HANDOFF_KEY);
    if (raw) {
      window.sessionStorage.removeItem(HANDOFF_KEY);
      const h = JSON.parse(raw) as { o?: string; t?: string };
      orderReference = h.o ?? null;
      token = h.t ?? null;
    }
  } catch {
    // ignore: fall through to the query string
  }
  const params = new URLSearchParams(window.location.search);
  if (params.has("order") || params.has("token")) {
    orderReference ??= params.get("order");
    token ??= params.get("token");
    params.delete("order");
    params.delete("token");
    const q = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : "") + window.location.hash);
  }
  if (!orderReference || !token || !REF.test(orderReference) || !BEARER.test(token)) return false;
  mergeSession(orderReference, token);
  return true;
}

/** Reads `#ref=...&t=...` (the hand-off from checkout when the order is not confirmed yet), stores it, and removes it from the address bar. */
export function adoptFragmentSession(): boolean {
  if (typeof window === "undefined" || !window.location.hash) return false;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const orderReference = params.get("ref");
  const statusToken = params.get("t");
  if (!orderReference || !statusToken) return false;
  mergeSession(orderReference, statusToken);
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return true;
}

/** Nothing in the URL and nothing in this tab: fall back to the order remembered in this browser (localStorage). */
function adoptSavedOrder(): boolean {
  if (loadOrderSession()) return false;
  const saved = getSavedOrderSnapshot();
  if (!saved) return false;
  saveOrderSession({ orderReference: saved.orderRef, statusToken: saved.orderToken });
  return true;
}

/** One pass, in priority order: the permanent link, the checkout hand-off, this tab's session, the browser's saved order. */
export function adoptSession(): void {
  if (!adoptHandoffSession() && !adoptFragmentSession()) adoptSavedOrder();
  adoptionDone = true;
  adoptionListeners.forEach((l) => l());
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