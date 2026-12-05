import { PRODUCT_SLUG } from "@/lib/config";

/**
 * The buyer's paid order, remembered in this browser (localStorage) so that:
 *   - /success/ can restore it when the URL has no order/token (the buyer closed the tab and came back), and
 *   - the home page can offer "open your files again".
 * It holds the long-lived recovery token (valid to 2027-03-31), which is a capability for this one order. It lives on the buyer's own
 * device only and is removed when the server says the order is refunded or the token is no longer valid.
 */
export const SAVED_ORDER_KEY = `phixl_paid_order_${PRODUCT_SLUG.replace(/-/g, "_")}`;

export interface SavedOrder {
  orderRef: string;
  orderToken: string;
  email: string;
  phone: string;
  productSlug: string;
  savedAt: string;
}

const REF_FORMAT = /^PHX-[0-9A-Z]{20}$/;
const TOKEN_FORMAT = /^v1\.\d{9,11}\.[0-9a-f]{64}$/;

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedValue: SavedOrder | null = null;

function parse(raw: string | null): SavedOrder | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<SavedOrder> | null;
    if (!s || typeof s !== "object") return null;
    if (typeof s.orderRef !== "string" || !REF_FORMAT.test(s.orderRef)) return null;
    if (typeof s.orderToken !== "string" || !TOKEN_FORMAT.test(s.orderToken)) return null;
    return {
      orderRef: s.orderRef,
      orderToken: s.orderToken,
      email: typeof s.email === "string" ? s.email : "",
      phone: typeof s.phone === "string" ? s.phone : "",
      productSlug: typeof s.productSlug === "string" ? s.productSlug : PRODUCT_SLUG,
      savedAt: typeof s.savedAt === "string" ? s.savedAt : "",
    };
  } catch {
    return null;
  }
}

/** Stable between calls while the stored value is unchanged (useSyncExternalStore requires that). */
export function getSavedOrderSnapshot(): SavedOrder | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SAVED_ORDER_KEY);
  } catch {
    // Storage blocked: nothing saved.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedValue = parse(raw);
  }
  return cachedValue;
}

export function subscribeSavedOrder(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SAVED_ORDER_KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveOrder(o: Omit<SavedOrder, "savedAt"> & { savedAt?: string }): void {
  try {
    window.localStorage.setItem(SAVED_ORDER_KEY, JSON.stringify({ ...o, savedAt: o.savedAt ?? new Date().toISOString() } satisfies SavedOrder));
  } catch {
    // Storage blocked or full: the page still works, it just cannot be restored later.
  }
  listeners.forEach((l) => l());
}

export function clearSavedOrder(): void {
  try {
    window.localStorage.removeItem(SAVED_ORDER_KEY);
  } catch {
    // see above
  }
  listeners.forEach((l) => l());
}

/** The permanent link to a paid order. A full page load (plain <a>), so the early script can keep the token out of analytics. */
export const orderPath = (orderRef: string, orderToken: string): string =>
  `/success/?order=${encodeURIComponent(orderRef)}&token=${encodeURIComponent(orderToken)}`;
