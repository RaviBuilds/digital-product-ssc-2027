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
  name: "SSC 2027 Marathi + Semi-English Study Planner",
  description:
    "A printable and mobile-friendly study planner for SSC 2027 students, in two editions (Marathi Medium and Semi-English Medium) for one price.",
  pricePaise: 14900,
  currency: "INR",
  active: true,
  currentRelease: "v1.3",
  landing: {
    eyebrow: "SSC 2027 · Marathi medium + Semi-English medium",
    headline: "SSC 2027 Marathi + Semi-English Study Planner",
    promise:
      "One purchase includes both editions: a Marathi Medium planner and a Semi-English Medium planner (Maths and Science labels in English). Each comes as an A4 print PDF, a phone-friendly PDF and a searchable HTML companion, 6 files in all.",
    coverAlt: "Cover of the SSC 2027 Marathi + Semi-English Study Planner, both editions included",
    included: [
      "Marathi Medium edition: A4 PDF, Phone PDF and Searchable HTML",
      "Semi-English Medium edition (Maths and Science in English): A4 PDF, Phone PDF and Searchable HTML",
      "Both editions have the same exam dates, 52 A4 pages, 16 printable pages and 134 phone screens",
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
      "Download all 6 files, grouped as Marathi Medium and Semi-English Medium, from the confirmation page or your email.",
      "Choose the path that fits you and follow the planner.",
    ],
    whoShouldBuy: [
      "Students preparing for the SSC 2027 examinations, in Marathi Medium or Semi-English Medium (Maths and Science in English).",
      "Parents who want a ready structure for their child's preparation.",
    ],
    languagePathDisclosure:
      "Paths A, B and C include the pre-filled examination-day sequence. The Custom Path includes blank planning grids that you fill in yourself.",
    faq: [
      {
        question: "How do I receive the planner?",
        answer:
          "After your payment is confirmed you can download all 6 files (3 Marathi Medium and 3 Semi-English Medium) from the confirmation page. They are also emailed to the address you verified, attached when they fit and otherwise as secure links.",
      },
      {
        question: "How many times can I download each file?",
        answer:
          "Each file can be downloaded up to 10 times from your personal link, and every file is counted separately. Using up the downloads of one file does not affect the others. Your link stays valid for 72 hours. If you lose it or need more downloads, write to support and quote your order reference. Files you have already downloaded, and files attached to your email, stay with you.",
      },
      {
        question: "What is the Semi-English edition?",
        answer:
          "It is the same planner for students who study Maths and Science in English. The exam dates, 52 A4 pages, 16 printable pages and 134 phone screens are identical. Maths and Science labels are in English, with Marathi glosses for parents on pages 3, 5 and 43. Both editions are included in the single purchase.",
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
      edition: "mr",
    },
    {
      slug: "phone",
      label: "Phone PDF",
      fileName: "ssc-2027-planner-phone.pdf",
      contentType: "application/pdf",
      edition: "mr",
    },
    {
      slug: "html",
      label: "Searchable HTML companion",
      fileName: "ssc-2027-planner-searchable.html",
      contentType: "text/html",
      edition: "mr",
    },
    {
      slug: "a4-semi",
      label: "A4 PDF (Semi-English)",
      fileName: "ssc-2027-planner-semi-english-a4.pdf",
      contentType: "application/pdf",
      edition: "semi",
    },
    {
      slug: "phone-semi",
      label: "Phone PDF (Semi-English)",
      fileName: "ssc-2027-planner-semi-english-phone.pdf",
      contentType: "application/pdf",
      edition: "semi",
    },
    {
      slug: "html-semi",
      label: "Searchable HTML companion (Semi-English)",
      fileName: "ssc-2027-planner-semi-english-searchable.html",
      contentType: "text/html",
      edition: "semi",
    },
  ],
  email: {
    fromAddress: "orders@mail.phixl.online",
    replyTo: "write2ravi14@gmail.com",
    subjectPrefix: "SSC 2027 Planner",
    supportEmail: "write2ravi14@gmail.com",
  },
  seo: {
    title: "SSC 2027 Marathi + Semi-English Study Planner | PHIXL",
    description:
      "SSC 2027 Study Planner in Marathi Medium and Semi-English Medium: A4 PDF, phone PDF and searchable HTML for one price. Instant download.",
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
