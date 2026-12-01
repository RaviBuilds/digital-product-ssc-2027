"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useProduct } from "@/lib/api";
import { formatPrice } from "@/lib/config";

type Store = ReturnType<typeof useProduct>;

const StoreContext = createContext<Store | null>(null);

/** Loads the product once from the commerce API and shares it with every CTA on the page. */
export function ProductProvider({ children }: { children: ReactNode }) {
  const store = useProduct();
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside ProductProvider");
  return store;
}

/** Formatted live price, or null while loading or unavailable. */
export function useLivePrice(): string | null {
  const store = useStore();
  return store.status === "ready" ? formatPrice(store.product.pricePaise) : null;
}
