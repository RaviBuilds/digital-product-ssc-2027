"use client";

import { useProduct } from "@/lib/api";
import { formatPrice } from "@/lib/config";

/** Price shown on the landing page, read from the commerce API (never from build-time data). */
export function LivePrice() {
  const state = useProduct();

  if (state.status === "loading") {
    return <p className="text-3xl font-bold text-slate-400" aria-busy="true">Loading price…</p>;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        <p>{state.message}</p>
        <button type="button" onClick={state.retry} className="mt-2 underline">Try again</button>
      </div>
    );
  }
  return <p className="text-3xl font-bold text-slate-900">{formatPrice(state.product.pricePaise)}</p>;
}
