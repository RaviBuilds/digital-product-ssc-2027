/**
 * STAGING-ONLY fixture product. It is deliberately NOT exported from ./index.ts and is NOT in PRODUCTS, so:
 *   - scripts/seed-products.mjs (the production seed) can never emit it,
 *   - the Worker and the production storefront build never see it,
 *   - lib/config.ts only selects it when NEXT_PUBLIC_APP_ENV=staging.
 * It is seeded only by scripts/staging-seed.mjs, which refuses any target that is not the staging D1.
 * The files are harmless placeholders marked "PHIXL STAGING TEST — NOT A CUSTOMER PRODUCT". They are not the SSC planner.
 */
import type { Product } from "@phixl/shared-types";

export const STAGING_MARKER = "PHIXL STAGING TEST — NOT A CUSTOMER PRODUCT";
export const STAGING_DOMAIN = "staging-ssc.phixl.online";
export const STAGING_FIXTURE_RELEASE = "stg1";

export const STAGING_FIXTURE_PRODUCT: Product = {
  id: "prod_staging_fixture_planner",
  slug: "fixture-planner",
  domain: STAGING_DOMAIN,
  name: "PHIXL Fixture Planner (STAGING TEST)",
  description: `${STAGING_MARKER}. Test Mode payments only.`,
  pricePaise: 9900,
  currency: "INR",
  active: true,
  currentRelease: STAGING_FIXTURE_RELEASE,
  landing: {
    eyebrow: "STAGING TEST · Not a customer product",
    headline: "PHIXL Fixture Planner (staging test)",
    promise: `${STAGING_MARKER}. This page exists only to test checkout, payment, fulfilment email and downloads with harmless files.`,
    coverAlt: "Placeholder cover for the staging fixture planner",
    included: [
      "Test A4 PDF",
      "Test Phone PDF",
      "Test HTML companion that opens in any web browser",
      "Secure download links after a Razorpay Test Mode payment is confirmed",
    ],
    formats: [
      { title: "A4 PDF (test)", description: "A one-page test PDF. It contains no planner content." },
      { title: "Phone PDF (test)", description: "A one-page test PDF in phone proportions. It contains no planner content." },
      { title: "HTML companion (test)", description: "A single test file you open in your web browser." },
    ],
    previews: [
      { id: "preview-1", caption: "Test preview", placeholder: true },
      { id: "preview-2", caption: "Test preview", placeholder: true },
      { id: "preview-3", caption: "Test preview", placeholder: true },
    ],
    howToUse: [
      "Verify your email and accept the terms.",
      "Pay with a Razorpay Test Mode method. No real money moves.",
      "Download the three test files from the confirmation page or your email.",
    ],
    whoShouldBuy: ["Nobody. This is a staging test product and is never sold."],
    languagePathDisclosure: "Not applicable. The staging test files contain no planner content.",
    faq: [
      {
        question: "How many times can I download each file?",
        answer:
          "Each file can be downloaded up to 10 times from your personal link, and every file is counted separately. Using up the downloads of one file does not affect the others.",
      },
    ],
    testimonials: [],
    disclaimer: `${STAGING_MARKER}. Test Mode only. No real payment is taken.`,
  },
  assets: [
    { slug: "a4", label: "A4 PDF", fileName: "phixl-staging-test-a4.pdf", contentType: "application/pdf" },
    { slug: "phone", label: "Phone PDF", fileName: "phixl-staging-test-phone.pdf", contentType: "application/pdf" },
    { slug: "html", label: "Searchable HTML companion", fileName: "phixl-staging-test-companion.html", contentType: "text/html" },
  ],
  email: {
    fromAddress: "orders@mail.phixl.online",
    replyTo: "write2ravi14@gmail.com",
    subjectPrefix: "PHIXL STAGING TEST",
    supportEmail: "write2ravi14@gmail.com",
  },
  seo: {
    title: "PHIXL Fixture Planner (staging test)",
    description: `${STAGING_MARKER}.`,
  },
};

/** asset slug -> file name inside products/fixture-planner/stg1/ in the STAGING bucket. */
export const STAGING_STORAGE_FILES: Readonly<Record<string, string>> = {
  a4: "fixture-a4.pdf",
  phone: "fixture-phone.pdf",
  html: "fixture-companion.html",
};

export const stagingR2Key = (assetSlug: string): string => {
  const file = STAGING_STORAGE_FILES[assetSlug];
  if (!file) throw new Error(`No staging storage file for ${assetSlug}`);
  return `products/${STAGING_FIXTURE_PRODUCT.slug}/${STAGING_FIXTURE_RELEASE}/${file}`;
};
