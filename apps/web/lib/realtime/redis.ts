import { createHash } from "node:crypto";

import { Redis } from "ioredis";

function digest(parts: Array<string>) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

// The integration can share one database across environments. Never broadcast
// customer identifiers or mail, even to another instance of this deployment.
export function streamKey() {
  const database = new URL(process.env.LETTERDESK_DATABASE_URL ?? "");
  const namespace = digest([
    process.env.VERCEL_ENV ?? "development",
    database.host,
    database.pathname,
  ]);

  return "letterdesk:v1:" + namespace;
}

export function topic(tenant: string, scope: string) {
  return digest([tenant, scope]);
}

export function connectRedis(blocking = false) {
  const url = process.env.REDIS_URL;
  if (!url || (process.env.VERCEL && !url.startsWith("rediss://"))) {
    throw Error("Redis connection unavailable");
  }

  const client = new Redis(url, {
    connectTimeout: 5000,
    commandTimeout: blocking ? 15_000 : 5000,
    retryStrategy: () => null,
    maxRetriesPerRequest: 0,
  });

  // Errors are handled by the awaiting command. Never log the connection URL.
  client.on("error", () => undefined);

  return client;
}

let writer: Redis | undefined;

export function publisher() {
  if (!writer || writer.status === "end" || writer.status === "close") {
    writer = connectRedis();
  }

  return writer;
}
