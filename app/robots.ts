import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/routes";

// Required for `output: "export"`: robots.txt is written to out/robots.txt at build time.
export const dynamic = "force-static";

/**
 * Production allows everything. Transactional pages are NOT disallowed here: a disallowed page cannot be crawled, so Google
 * would never see its noindex tag. Staging blocks all crawlers.
 */
export default function robots(): MetadataRoute.Robots {
  if (process.env.NEXT_PUBLIC_APP_ENV === "staging") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
