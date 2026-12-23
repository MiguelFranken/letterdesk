import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  envDir: false,
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    unstubEnvs: true,
    clearMocks: true,
    unstubGlobals: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      thresholds: { lines: 90, statements: 85, branches: 75, functions: 90 },
      include: [
        "lib/**/*.{ts,tsx}",
        "app/**/*actions.ts",
        "app/api/**/route.ts",
      ],
      reporter: ["text", "html", "json-summary"],
    },
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["./tests/integration/support/postgres.ts"],
          setupFiles: ["./tests/integration/support/setup.ts"],
          testTimeout: 15_000,
        },
      },
    ],
  },
});
