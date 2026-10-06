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
    "build/**",
    "next-env.d.ts",
    // Copied verbatim from node_modules by `pnpm sync:pdfjs` — third-party, minified.
    "public/pdf.worker.min.mjs",
    "public/standard_fonts/**",
    "public/wasm/**",
  ]),
]);

export default eslintConfig;
