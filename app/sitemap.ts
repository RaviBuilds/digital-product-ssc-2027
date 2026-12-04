import type { MetadataRoute } from "next";
import { ROUTES, SITE_URL } from "@/lib/seo/routes";

// Required for `output: "export"`: the sitemap is written to out/sitemap.xml at build time.
export const dynamic = "force-static";

/**
 * Indexable pages only (transactional pages are excluded). `lastModified` is the real content date from the route registry,
 * never the build time, so Google can trust it. priority and changefreq are omitted because Google ignores them.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return ROUTES.filter((r) => r.inSitemap).map((r) => ({
    url: `${SITE_URL}${r.path}`,
    lastModified: r.modified,
  }));
}
