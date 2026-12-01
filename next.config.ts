import type { NextConfig } from "next";

// Static export for Cloudflare Pages. The shared payment backend is a separate Worker,
// so no Next.js server runtime is needed. cacheComponents / partialPrefetching were
// removed from the template config because they target the server runtime.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
