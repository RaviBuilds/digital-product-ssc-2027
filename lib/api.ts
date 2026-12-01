"use client";

import { useEffect, useState } from "react";
import type { ApiErrorBody, PublicProduct } from "@phixl/shared-types";
import { API_BASE_URL, PRODUCT_SLUG } from "@/lib/config";

export type ProductState =
  | { status: "loading" }
  | { status: "ready"; product: PublicProduct }
  | { status: "error"; message: string };

/**
 * Loads the product from the commerce API. The API (backed by D1) owns the price,
 * status and assets. The browser only displays what the API returns and has no way
 * to supply or override an amount.
 */
export async function fetchProduct(
  slug: string = PRODUCT_SLUG,
  signal?: AbortSignal,
): Promise<PublicProduct> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/v1/products/${encodeURIComponent(slug)}`, {
      signal,
      headers: { Accept: "application/json" },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new Error("We could not reach the store. Check your connection and try again.");
  }
  if (res.ok) return (await res.json()) as PublicProduct;

  if (res.status === 404) {
    throw new Error("This product is not available for purchase right now.");
  }
  let detail = "";
  try {
    detail = ((await res.json()) as ApiErrorBody).error.message;
  } catch {
    // Non-JSON error body: fall through to the generic message.
  }
  throw new Error(
    detail
      ? `The store could not load this product (${detail})`
      : `The store could not load this product (error ${res.status}). Please try again shortly.`,
  );
}

export function useProduct(): ProductState & { retry: () => void } {
  const [state, setState] = useState<ProductState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchProduct(PRODUCT_SLUG, controller.signal)
      .then((product) => setState({ status: "ready", product }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Something went wrong.",
        });
      });
    return () => controller.abort();
  }, [attempt]);

  return {
    ...state,
    retry: () => {
      setState({ status: "loading" });
      setAttempt((n) => n + 1);
    },
  };
}
