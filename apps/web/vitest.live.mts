import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

import { defineConfig } from "vitest/config";

if (process.env.CI || process.env.VERCEL) {
  throw Error("Paid evals are local only.");
}

const credentials = ["AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"];
if (!credentials.some((key) => process.env[key])) {
  const local = new URL(".env.local", import.meta.url);
  if (existsSync(local)) {
    const values = parseEnv(readFileSync(local, "utf8"));
    for (const key of credentials) {
      if (values[key]) {
        process.env[key] = values[key];
      }
    }
  }
}

if (!credentials.some((key) => process.env[key])) {
  throw Error("Set AI_GATEWAY_API_KEY or refresh the local Vercel OIDC token.");
}

export default defineConfig({
  envDir: false,
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["tests/live/*.test.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    reporters: ["verbose"],
  },
});
