import { defineConfig } from "oxfmt";

import { ignored } from "./tooling/ignored.ts";

export default defineConfig({
  printWidth: 80,
  ignorePatterns: [...ignored, "pnpm-lock.yaml"],
  sortImports: {
    internalPattern: ["@/", "@letterdesk/"],
    newlinesBetween: true,
    sortSideEffects: false,
  },
});
