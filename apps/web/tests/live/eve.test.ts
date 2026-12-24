import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

import { Client } from "eve/client";
import { expect, test } from "vitest";

import { summaryRequest } from "@/lib/agent/stream";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    throw Error("No local HTTP port");
  }

  return address.port;
}

async function timedSummary(client: Client, prewarm: boolean) {
  const message = JSON.stringify({ request: summaryRequest });
  const idle = prewarm ? await client.sessions.create() : undefined;
  if (idle) {
    await delay(1200);
  }

  const started = performance.now();
  const session = idle && client.sessions.attach(idle.session.id);
  const turn = session
    ? {
        session,
        delivery: await session.send(message, { idempotencyKey: "first" }),
      }
    : await client.sessions.create({ message });

  try {
    let firstTextMs: number | undefined;
    const signal = AbortSignal.timeout(20_000);
    for await (const event of turn.delivery.stream({ signal })) {
      if (event.type === "content.delta" && event.data.kind === "text") {
        firstTextMs ??= performance.now() - started;
      }
    }

    const result = await turn.delivery.result({ signal });
    console.info("Eve summary", {
      prewarm,
      firstTextMs,
      totalMs: performance.now() - started,
    });

    expect(firstTextMs).toBeDefined();
    expect(result.status).toBe("completed");
    expect(result.reply).toMatch(/voucher|gift card/i);
  } finally {
    await turn.session.end({ signal: AbortSignal.timeout(5000) });
  }
}

test("Eve summarizes through the actual channel with and without prewarming", async () => {
  expect.assertions(6);
  const secret = randomUUID();
  const context = createServer((request, response) => {
    if (
      request.url !== "/api/agent-context" ||
      request.headers.authorization !== "Bearer " + secret
    ) {
      response.writeHead(401);
      response.end();

      return;
    }

    response.setHeader("Content-Type", "application/json");
    response.end(
      JSON.stringify({
        exchange: [
          {
            from: "customer",
            subject: "Voucher",
            body: "How long is my gift voucher valid?",
            at: "2026-06-02T10:00:00Z",
          },
        ],
      }),
    );
  });

  const reservation = createServer();
  const port = await listen(reservation);
  reservation.close();
  const contextPort = await listen(context);
  const baseUrl = "http://127.0.0.1:" + port;
  const server = spawn(
    process.execPath,
    [
      "node_modules/eve/bin/eve.js",
      "dev",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--no-ui",
      "--no-default-extensions",
    ],
    {
      env: {
        ...process.env,
        // Eve replaces authored models with bootstrap responses in test mode.
        NODE_ENV: "development",
        VITEST: undefined,
        BETTER_AUTH_URL: "http://127.0.0.1:" + contextPort,
        LETTERDESK_EVE_SECRET: secret,
      },
      stdio: "inherit",
    },
  );

  try {
    for (let attempt = 0; ; attempt++) {
      if (server.exitCode !== null || attempt >= 60) {
        throw Error(
          "Could not start Eve. Stop any running dev server for this checkout.",
        );
      }

      const response = await fetch(baseUrl, {
        signal: AbortSignal.timeout(1000),
      }).catch(() => undefined);

      if (response) {
        await response.body?.cancel();
        break;
      }

      await delay(200);
    }

    const client = new Client({
      baseUrl,
      auth: { bearer: secret },
      redirect: "manual",
      headers: {
        "x-letterdesk-zone": "UTC",
        "x-letterdesk-scope": JSON.stringify({
          tenant: "test",
          userId: "eval",
          team: "eval",
          thread: "voucher",
        }),
      },
    });

    await timedSummary(client, false);
    await timedSummary(client, true);
  } finally {
    server.kill();
    context.close();
  }
}, 90_000);
