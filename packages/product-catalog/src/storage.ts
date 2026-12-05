/**
 * SERVER-ONLY R2 storage mapping. Never import this from the Next.js storefront.
 * It is used by the seed script and, from Phase 2, the Worker's download route.
 *
 * Keys are scoped to the product and its release, e.g. products/ssc-2027/v1.1/planner-a4.pdf,
 * so replacing a release never overwrites files that earlier buyers may still download.
 */
import type { Product } from "@phixl/shared-types";

/** product slug -> asset slug -> file name inside the product/release folder of the private bucket. */
export const STORAGE_FILES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "ssc-2027": {
    a4: "planner-a4.pdf",
    phone: "planner-phone.pdf",
    html: "planner-searchable.html",
    "a4-semi": "planner-semi-a4.pdf",
    "phone-semi": "planner-semi-phone.pdf",
    "html-semi": "planner-semi-searchable.html",
  },
};

export function getAssetR2Key(product: Product, asset: Product["assets"][number]): string {
  const file = STORAGE_FILES[product.slug]?.[asset.slug];
  if (!file || !/^[A-Za-z0-9._-]+$/.test(file)) {
    throw new Error(`No valid storage file for ${product.slug}/${asset.slug}`);
  }
  return `products/${product.slug}/${product.currentRelease}/${file}`;
}
