import { PRODUCT } from "@/lib/config";
import { ogImageAbsoluteUrl } from "./ogImage";
import { COVER_IMAGE, DESKTOP_IMAGE } from "./images";
import { SITE_URL, absoluteUrl, type RouteDef } from "./routes";

/** schema.org node builders. Combine them with `graph()` and render with <JsonLd />. */
export type JsonNode = Record<string, unknown>;

const ORG_ID = `${SITE_URL}/#org`;
const WEBSITE_ID = `${SITE_URL}/#website`;

export function organizationNode(): JsonNode {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: "PHIXL",
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/logo.png`,
    email: PRODUCT.email.supportEmail,
  };
}

export function websiteNode(): JsonNode {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: "PHIXL SSC 2027",
    url: `${SITE_URL}/`,
    inLanguage: ["mr-IN", "en-IN"],
    publisher: { "@id": ORG_ID },
  };
}

/** Price comes from the catalogue at build time. The API still decides the real charge at checkout. */
export function productNode(description: string): JsonNode {
  return {
    "@type": "Product",
    "@id": `${SITE_URL}/#product`,
    name: "SSC 2027 Marathi + Semi-English Study Planner (दहावी 2027 अभ्यास प्लॅनर, मराठी + Semi-English)",
    description,
    image: [ogImageAbsoluteUrl(SITE_URL), `${SITE_URL}${COVER_IMAGE.src}`, `${SITE_URL}${DESKTOP_IMAGE.src}`],
    sku: PRODUCT.slug,
    brand: { "@type": "Brand", name: "PHIXL" },
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/`,
      price: String(PRODUCT.pricePaise / 100),
      priceCurrency: PRODUCT.currency,
      availability: "https://schema.org/InStock",
      seller: { "@id": ORG_ID },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "IN",
        returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
        merchantReturnLink: absoluteUrl("/refund-policy/"),
      },
    },
  };
}

export function articleNode(route: RouteDef): JsonNode {
  const url = absoluteUrl(route.path);
  return {
    "@type": "Article",
    "@id": `${url}#article`,
    headline: route.h1,
    description: route.description,
    inLanguage: route.lang === "mr" ? "mr-IN" : "en-IN",
    datePublished: route.published,
    dateModified: route.modified,
    author: { "@id": ORG_ID },
    publisher: { "@id": ORG_ID },
    image: ogImageAbsoluteUrl(SITE_URL),
    mainEntityOfPage: url,
    isPartOf: { "@id": WEBSITE_ID },
  };
}

export function breadcrumbNode(route: RouteDef): JsonNode {
  const home = route.lang === "mr" ? "मुख्य पान" : "Home";
  return {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: home, item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: route.shortName, item: absoluteUrl(route.path) },
    ],
  };
}

export interface FaqEntry {
  question: string;
  answer: string;
}

export function faqNode(items: readonly FaqEntry[], lang: "en" | "mr"): JsonNode {
  return {
    "@type": "FAQPage",
    inLanguage: lang === "mr" ? "mr-IN" : "en-IN",
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

export function graph(...nodes: JsonNode[]): JsonNode {
  return { "@context": "https://schema.org", "@graph": nodes };
}
