import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const p = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@phixl/shared-types": p("../../packages/shared-types/src/index.ts"),
      "@phixl/product-catalog": p("../../packages/product-catalog/src/index.ts"),
    },
  },
});
