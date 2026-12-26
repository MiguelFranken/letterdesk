import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:39609";

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL },
  webServer: {
    command: "pnpm build && pnpm start --hostname 127.0.0.1 --port 39609",
    url: baseURL,
    timeout: 180_000,
    env: {
      LETTERDESK_INSTANT_TEST: "1",
      EVE_NEXT_PRODUCTION_ORIGIN: "http://127.0.0.1:1",
      VERCEL_ENV: "preview",
      VERCEL_URL: "127.0.0.1:39609",
      BETTER_AUTH_URL: "",
      BETTER_AUTH_SECRET: "",
      LETTERDESK_DATABASE_URL: "",
    },
  },
});
