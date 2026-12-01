/**
 * Central product catalogue.
 *
 * Single source of truth for every PHIXL product. It is imported by:
 *  - the Next.js storefront (build time, selected by NEXT_PUBLIC_PRODUCT_SLUG)
 *  - the commerce Worker (server side: price, domain and CORS validation)
 *  - scripts/seed-products.mjs (generates D1 seed SQL)
 *
 * Only `import type` is used for other packages so Node can run this file directly.
 * Landing copy is structural placeholder text. Final academic content is supplied later.
 */
import type { Product, PublicProduct } from "@phixl/shared-types";

const SSC_2027: Product = {
  id: "prod_ssc_2027",
  slug: "ssc-2027",
  domain: "ssc.phixl.online",
  name: "SSC 2027 Marathi Study Planner",
  description:
    "A printable and mobile-friendly study planner for SSC 2027 students.",
  pricePaise: 9900,
  currency: "INR",
  active: true,
  currentRelease: "v1.1",
  landing: {
    eyebrow: "SSC 2027 · Marathi medium",
    headline: "SSC 2027 Marathi Study Planner",
    promise:
      "One structured planner to organise your SSC 2027 preparation, available as an A4 print PDF, a phone-friendly PDF and a searchable HTML companion.",
    coverAlt: "Placeholder cover for the SSC 2027 Marathi Study Planner",
    included: [
      "A4 PDF planner for printing",
      "Phone PDF planner for reading on a mobile screen",
      "Searchable HTML companion that opens in any web browser",
      "Instant secure download after payment is confirmed",
      "Your files sent to your verified email, attached when they fit and otherwise as secure download links",
    ],
    formats: [
      {
        title: "A4 PDF",
        description:
          "Sized for A4 paper so you can print it and fill it in by hand.",
      },
      {
        title: "Phone PDF",
        description:
          "Laid out for a phone screen so you can read it without zooming.",
      },
      {
        title: "Searchable HTML companion",
        description:
          "A single file you open in your web browser to search the planner content.",
      },
    ],
    previews: [
      { id: "preview-1", caption: "Sample page preview", placeholder: true },
      { id: "preview-2", caption: "Sample page preview", placeholder: true },
      { id: "preview-3", caption: "Sample page preview", placeholder: true },
    ],
    howToUse: [
      "Verify your email and complete the secure payment.",
      "Download the A4 PDF, the Phone PDF and the HTML companion from the confirmation page or your email.",
      "Choose the path that fits you and follow the planner.",
    ],
    whoShouldBuy: [
      "Students preparing for the SSC 2027 examinations.",
      "Parents who want a ready structure for their child's preparation.",
    ],
    languagePathDisclosure:
      "Paths A, B and C include the pre-filled examination-day sequence. The Custom Path includes blank planning grids that you fill in yourself.",
    faq: [
      {
        question: "How do I receive the planner?",
        answer:
          "After your payment is confirmed you can download all the files from the confirmation page. They are also emailed to the address you verified, attached when they fit and otherwise as secure links.",
      },
      {
        question: "How many times can I download each file?",
        answer:
          "Each file can be downloaded up to 10 times from your personal link, and every file is counted separately. Using up the downloads of one file does not affect the others. Your link stays valid for 72 hours. If you lose it or need more downloads, write to support and quote your order reference. Files you have already downloaded, and files attached to your email, stay with you.",
      },
      {
        question: "Is this an official publication?",
        answer:
          "No. This is an independent planner and is not published by or affiliated with any examination board.",
      },
    ],
    testimonials: [],
    disclaimer:
      "This is an independent study planner. It is not published, endorsed or affiliated with any examination board or government body.",
  },
  assets: [
    {
      slug: "a4",
      label: "A4 PDF",
      fileName: "ssc-2027-planner-a4.pdf",
      contentType: "application/pdf",
    },
    {
      slug: "phone",
      label: "Phone PDF",
      fileName: "ssc-2027-planner-phone.pdf",
      contentType: "application/pdf",
    },
    {
      slug: "html",
      label: "Searchable HTML companion",
      fileName: "ssc-2027-planner-searchable.html",
      contentType: "text/html",
    },
  ],
  email: {
    fromAddress: "orders@mail.phixl.online",
    replyTo: "write2ravi14@gmail.com",
    subjectPrefix: "SSC 2027 Planner",
    supportEmail: "write2ravi14@gmail.com",
  },
  seo: {
    title: "SSC 2027 Marathi Study Planner | PHIXL",
    description:
      "SSC 2027 Marathi Study Planner as an A4 PDF and a phone PDF. Secure payment and instant download.",
  },
};

export const PRODUCTS: readonly Product[] = [SSC_2027];

/** Root domain that hosts the separate photo-restoration app. Products must never use it. */
export const RESERVED_ROOT_DOMAIN = "phixl.online";
export const SHARED_API_DOMAIN = "api.phixl.online";

export function getProductBySlug(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}

export function getProductById(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

export function getActiveProducts(): Product[] {
  return PRODUCTS.filter((p) => p.active);
}

/** Hostnames allowed to call the API (registered, active product domains). */
export function getAllowedProductDomains(): string[] {
  return getActiveProducts().map((p) => p.domain);
}

/** True only when `origin` is the HTTPS origin of the product's registered domain. */
export function isOriginPermittedForProduct(
  product: Product,
  origin: string,
): boolean {
  return origin === `https://${product.domain}`;
}

export function toPublicProduct(product: Product): PublicProduct {
  return {
    id: product.id,
    slug: product.slug,
    domain: product.domain,
    name: product.name,
    description: product.description,
    pricePaise: product.pricePaise,
    currency: product.currency,
    currentRelease: product.currentRelease,
    assets: product.assets.map((a) => ({
      slug: a.slug,
      label: a.label,
      fileName: a.fileName,
    })),
    supportEmail: product.email.supportEmail,
  };
}

/** Throws if the catalogue is internally inconsistent. Run in tests and at build. */
export function validateCatalog(products: readonly Product[] = PRODUCTS): void {
  const ids = new Set<string>();
  const slugs = new Set<string>();
  const domains = new Set<string>();
  for (const p of products) {
    if (ids.has(p.id)) throw new Error(`Duplicate product id: ${p.id}`);
    if (slugs.has(p.slug)) throw new Error(`Duplicate product slug: ${p.slug}`);
    if (domains.has(p.domain))
      throw new Error(`Duplicate product domain: ${p.domain}`);
    ids.add(p.id);
    slugs.add(p.slug);
    domains.add(p.domain);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug))
      throw new Error(`Invalid slug: ${p.slug}`);
    if (!Number.isInteger(p.pricePaise) || p.pricePaise <= 0)
      throw new Error(`Price must be a positive integer in paise: ${p.slug}`);
    if (
      p.domain === RESERVED_ROOT_DOMAIN ||
      p.domain === SHARED_API_DOMAIN ||
      !p.domain.endsWith(`.${RESERVED_ROOT_DOMAIN}`)
    )
      throw new Error(`Product domain must be a product subdomain: ${p.domain}`);
    const assetSlugs = new Set<string>();
    for (const a of p.assets) {
      if (assetSlugs.has(a.slug))
        throw new Error(`Duplicate asset slug ${a.slug} in ${p.slug}`);
      assetSlugs.add(a.slug);
    }
  }
}
