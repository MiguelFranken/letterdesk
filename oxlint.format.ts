import { defineConfig } from "oxlint";

import { ignored } from "./tooling/ignored.ts";

// The formatting command should only apply layout fixes.
export default defineConfig({
  ignorePatterns: ignored,
  categories: { correctness: "off" },
  jsPlugins: ["./tooling/spacing.mjs"],
  rules: {
    "letterdesk/module-spacing": "error",
    "one-var": ["error", "never"],
  },
});
