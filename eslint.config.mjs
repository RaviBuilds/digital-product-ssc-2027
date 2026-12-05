import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "workers/**/.wrangler/**",
    "build/**",
    "next-env.d.ts",
    // Local reference workspace and marketing exports are not part of the storefront.
    "Digital Products/**",
    "marketing-assets/**",
  ]),
]);

export default eslintConfig;
