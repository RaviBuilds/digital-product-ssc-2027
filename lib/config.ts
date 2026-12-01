import { getProductBySlug } from "@phixl/product-catalog";
import { STAGING_FIXTURE_PRODUCT } from "../packages/product-catalog/src/staging";

const slug = process.env.NEXT_PUBLIC_PRODUCT_SLUG ?? "ssc-2027";
export const PRODUCT_SLUG = slug;
// The staging fixture exists only in a build explicitly marked as staging. A production build cannot select it.
const isStagingFixture = slug === STAGING_FIXTURE_PRODUCT.slug;
if (isStagingFixture && process.env.NEXT_PUBLIC_APP_ENV !== "staging") {
  throw new Error(`NEXT_PUBLIC_PRODUCT_SLUG "${slug}" is a staging test product and needs NEXT_PUBLIC_APP_ENV=staging.`);
}
const product = isStagingFixture ? STAGING_FIXTURE_PRODUCT : getProductBySlug(slug);
if (!product) {
  throw new Error(`NEXT_PUBLIC_PRODUCT_SLUG "${slug}" is not in the product catalogue.`);
}

/** Static content (copy, SEO, support email) for the product this build serves. Price and status come from the API. Selected at build time; one Pages project per product. */
export const PRODUCT = product;
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "https://api.phixl.online";

/** Display only. The API always decides the real charge. */
export function formatPrice(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
