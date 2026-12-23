import { defineConfig } from "oxlint";

import formatting from "./oxlint.format.ts";

export default defineConfig({
  ...formatting,
  plugins: ["typescript", "react", "nextjs", "unicorn", "oxc", "vitest"],
  categories: { correctness: "error" },
});
