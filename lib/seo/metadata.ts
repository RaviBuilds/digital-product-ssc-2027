import type { Metadata } from "next";
import { OG_IMAGE } from "./ogImage";
import { getRoute, type RouteDef } from "./routes";

/**
 * Complete per-page metadata. Next.js merges metadata shallowly, so `openGraph` and `twitter` here replace the root layout's
 * objects entirely. They are therefore always written out in full.
 */
export function buildMetadata(pathOrRoute: string | RouteDef): Metadata {
  const route = typeof pathOrRoute === "string" ? getRoute(pathOrRoute) : pathOrRoute;
  const isArticle = route.kind === "guide";
  return {
    title: route.title,
    description: route.description,
    alternates: { canonical: route.path },
    openGraph: {
      type: isArticle ? "article" : "website",
      url: route.path,
      siteName: "PHIXL",
      locale: route.lang === "mr" ? "mr_IN" : "en_IN",
      title: route.title,
      description: route.description,
      images: [OG_IMAGE],
      ...(isArticle ? { publishedTime: route.published, modifiedTime: route.modified } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: route.title,
      description: route.description,
      images: [OG_IMAGE.url],
    },
  };
}

/** Policy pages: own title, description and canonical. No Open Graph image or article data. */
export function buildPolicyMetadata(path: string): Metadata {
  const route = getRoute(path);
  return {
    title: route.title,
    description: route.description,
    alternates: { canonical: route.path },
  };
}
