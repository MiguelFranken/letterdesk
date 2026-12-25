import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

import { Client } from "eve/client";
import { expect, test } from "vitest";

import { firstTurn } from "@/lib/agent/session";
import { summaryRequest } from "@/lib/agent/stream";
import { draftRequest } from "@/lib/drafts/request";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    throw Error("No local HTTP port");
  }

  return address.port;
}

async function timedTurn(
  client: Client,
  idleClient: Client | undefined,
  automatic: boolean,
) {
  const message = automatic
    ? draftRequest(
        "Gift vouchers last 24 months and are valid in Berlin. Answer in English.",
      )
    : JSON.stringify({ request: summaryRequest });

  const idle = await idleClient?.sessions.create();
  if (idle) {
    await delay(automatic ? 2000 : 1200);
  }

  const started = performance.now();
  const turn = await firstTurn(client, message, idle?.session.id);
  const admissionMs = performance.now() - started;
  try {
    let firstTextMs: number | undefined;
    const signal = AbortSignal.timeout(20_000);
    for await (const event of turn.delivery.stream({ signal })) {
      if (event.type === "content.delta" && event.data.kind === "text") {
        firstTextMs ??= performance.now() - started;
      }
    }

    const result = await turn.delivery.result({ signal });
    console.info("Eve timing", {
      automatic,
      prewarmed: turn.prewarmed,
      admissionMs,
      firstTextMs,
      totalMs: performance.now() - started,
    });

    expect(turn.prewarmed).toBe(!!idle);
    expect(firstTextMs).toBeDefined();
    expect(result.status).toBe("completed");
    expect(result.reply).toMatch(
      automatic
        ? /(?=.*(?:24 months|two years|2 years))(?=.*Berlin)/is
        : /voucher|gift card/i,
    );
  } finally {
    await turn.session.end({ signal: AbortSignal.timeout(5000) });
  }
}

test.each([
  { task: "sidebar summary", automatic: false },
  { task: "automatic draft", automatic: true },
])(
  "Eve $task with and without prewarming",
  async ({ automatic }) => {
    expect.assertions(8);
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
              awaitingReply: true,
              body: "How long is my gift voucher valid?",
              at: "2026-06-02T10:00:00Z",
            },
            ...(automatic
              ? [
                  {
                    from: "customer",
                    subject: "Voucher",
                    awaitingReply: true,
                    body: "And where can I use it?",
                    at: "2026-06-02T10:00:01Z",
                  },
                ]
              : []),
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

      const runId = randomUUID();

      function client(prepare: boolean) {
        return new Client({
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
              run: automatic ? runId : undefined,
              expires: prepare ? undefined : Date.now() + 240_000,
            }),
          },
        });
      }

      await timedTurn(client(false), undefined, automatic);
      await timedTurn(client(false), client(true), automatic);
    } finally {
      server.kill();
      context.close();
    }
  },
  90_000,
);
