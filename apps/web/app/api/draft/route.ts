import { createHash } from "node:crypto";

import { waitUntil } from "@vercel/functions";
import { and, eq, sql } from "drizzle-orm";
import {
  Client,
  SessionNotActiveError,
  ClientSessionStrandedError,
} from "eve/client";
import { z } from "zod";

import { draftStream, timelineStream } from "@/lib/agent/stream";
import { AgentUiStream } from "@/lib/agent/ui-stream";
import { db, scoped } from "@/lib/db";
import { samples } from "@/lib/inbox/samples";
import { list } from "@/lib/mcp/store";
import { identity } from "@/lib/workspace/session";
import { seal, unseal } from "@/lib/workspace/vault";
import { rateLimit } from "@letterdesk/database/auth";
import { messages } from "@letterdesk/database/schema";
import { timeZone } from "@letterdesk/database/time-zone";

export const maxDuration = 90;
const turn = z.strictObject({
  prepared: z.string().max(2048).optional(),
  thread: z.string().max(64).nullable(),
  demo: z.boolean(),
  server: z.union([z.uuid(), z.literal("all")]).optional(),
  decision: z
    .object({ ticket: z.string().max(12_000), allow: z.boolean() })
    .optional(),
  zone: timeZone.default("UTC"),
  request: z.string().trim().min(1).max(2000),
  currentDraft: z.string().max(30_000).optional(),
  history: z
    .array(
      z.strictObject({
        request: z.string().max(2000),
        reply: z.string().max(6000),
      }),
    )
    .max(4),
});

const prepare = turn.pick({ thread: true, server: true, zone: true }).extend({
  prewarm: z.literal(true),
  demo: z.literal(false),
  hasDraft: z.boolean(),
});

const input = z.union([turn, prepare]);

// Only display the resolved MCP tool name. Connector IDs, arguments, results
// and provider labels stay on the server.
function toolLabel(name: string) {
  const mcp = /^mcp-[a-f0-9]{32}__([a-zA-Z0-9_.-]{1,128})$/.exec(name);
  if (mcp) {
    return "MCP · " + mcp[1];
  }

  if (name === "eve__search") {
    return "Find tools";
  }

  if (name === "eve__tool") {
    return "MCP lookup";
  }

  return /^[a-zA-Z0-9_.]{1,80}$/.test(name) ? name : "Tool";
}

async function allowed(tenant: string, prewarm: boolean) {
  const key = (prewarm ? "letterdesk:prewarm:" : "letterdesk:draft:") + tenant;
  const now = Date.now();
  const expired = sql`${rateLimit.lastRequest} <= ${now - 60_000}`;
  const [row] = await db()
    .insert(rateLimit)
    .values({ id: key, key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimit.count}+1 end`,
        lastRequest: sql`case when ${expired} then ${now} else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count });

  return row.count <= 10;
}

function preparedSession(tenant: string, key: string, ticket: string) {
  try {
    const session = z.object({
      sessionId: z.string().min(1),
      expires: z.number().min(Date.now()),
    });

    return session.parse(unseal(tenant, key, ticket)).sessionId;
  } catch {
    // Changed identity, thread, connector permissions or draft context.
    return undefined;
  }
}

const fail = (status: number) => new Response(null, { status });

async function respond(
  req: Request,
  started: number,
  prewarmed: boolean,
  complete: (emit?: (event: unknown) => void) => Promise<Response>,
) {
  if (!req.headers.get("accept")?.includes(draftStream)) {
    return await complete();
  }

  const encoder = new TextEncoder();
  const setupMs = Math.round(performance.now() - started);
  let firstTextMs: number | undefined;
  let cancelled = false;
  const body = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) => {
        if (
          firstTextMs === undefined &&
          event &&
          typeof event === "object" &&
          "delta" in event &&
          event.delta
        ) {
          firstTextMs = Math.round(performance.now() - started);
        }

        if (!cancelled) {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        }
      };

      try {
        const final = await complete(send);
        send(final.ok ? await final.json() : { error: true });
      } catch {
        send({ error: true });
      } finally {
        if (process.env.VERCEL_ENV === "production") {
          console.info("Agent stream timing", {
            prewarmed,
            setupMs,
            firstTextMs,
            totalMs: Math.round(performance.now() - started),
            cancelled,
          });
        }

        if (!cancelled) {
          controller.close();
        }
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": draftStream + "; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(req: Request) {
  const started = performance.now();
  const baseUrl = process.env.BETTER_AUTH_URL;
  const bearer = process.env.LETTERDESK_EVE_SECRET;
  if (!baseUrl || !bearer || bearer.length < 32) {
    return fail(503);
  }

  if (
    req.headers.get("origin") !== baseUrl ||
    req.headers.get("content-type") !== "application/json"
  ) {
    return fail(403);
  }

  if (Number(req.headers.get("content-length")) > 260_000) {
    return fail(413);
  }

  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail(400);
  }

  const { thread, demo } = parsed.data;
  const localDemo =
    demo &&
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL &&
    process.env.LETTERDESK_DEMO_AGENT === "1";

  if (demo && !localDemo) {
    return fail(403);
  }

  const who = localDemo ? null : await identity();
  if (!localDemo && !who) {
    return fail(401);
  }

  if (thread !== null) {
    if (!demo && !z.uuid().safeParse(thread).success) {
      return fail(400);
    }

    const rows = who
      ? await scoped(who.tenant, (tx) =>
          tx
            .select({ status: messages.status })
            .from(messages)
            .where(
              and(eq(messages.thread, thread), eq(messages.status, "received")),
            )
            .limit(1),
        )
      : samples.filter((m) => m.thread === thread);

    if (!rows.some((m) => m.status === "received")) {
      return fail(404);
    }
  }

  if (!(await allowed(who?.tenant ?? "local-demo", "prewarm" in parsed.data))) {
    return fail(429);
  }

  const selected = parsed.data.server;
  const connectors =
    who && selected
      ? (await list(who)).filter((s) => selected === "all" || s.id === selected)
      : [];

  if (selected && selected !== "all" && !connectors.length) {
    return fail(409);
  }

  const catalogKey = createHash("sha256")
    .update(
      connectors
        .map((s) => s.id + ":" + s.version)
        .sort()
        .join(","),
    )
    .digest("hex");

  const scope = {
    tenant: who?.tenant ?? "demo",
    team: who?.team ?? "demo",
    thread,
    userId: who?.userId ?? "demo",
    server: connectors.some((s) => s.tools.some((t) => t.mode !== "off"))
      ? selected
      : undefined,
  };

  const hasDraft =
    "prewarm" in parsed.data
      ? parsed.data.hasDraft
      : !!parsed.data.currentDraft?.trim();

  const binding = JSON.stringify({
    ...scope,
    hasDraft,
    zone: parsed.data.zone,
    catalogKey,
  });

  const warmKey = "prewarm:" + binding;

  try {
    const client = new Client({
      baseUrl,
      auth: { bearer },
      headers: {
        "x-letterdesk-zone": parsed.data.zone,
        "x-letterdesk-scope": JSON.stringify({
          ...scope,
          hasDraft,
          expires: Date.now() + 360_000,
        }),
      },
      redirect: "manual",
    });

    if ("prewarm" in parsed.data) {
      const idle = await client.sessions.create({ signal: req.signal });
      const prepared = seal(scope.tenant, warmKey, {
        sessionId: idle.session.id,
        expires: Date.now() + 90_000,
      });

      return Response.json(
        { prepared },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const { request, history, decision, currentDraft, prepared } = parsed.data;
    const message = JSON.stringify({
      currentDraft,
      history: history.length ? history : undefined,
      request,
    });

    const idleId =
      prepared && who && !decision
        ? preparedSession(who.tenant, warmKey, prepared)
        : undefined;

    let prewarmed = false;

    async function startTurn() {
      if (idleId) {
        const session = client.sessions.attach(idleId);
        try {
          // A ticket authorizes only the first delivery, including on retries.
          const delivery = await session.send(message, {
            idempotencyKey: "first",
          });

          prewarmed = true;

          return { session, delivery };
        } catch (error) {
          // Only retry errors for which Eve guarantees no accepted delivery.
          if (
            !SessionNotActiveError.is(error) &&
            !ClientSessionStrandedError.is(error)
          ) {
            throw error;
          }
        }
      }

      return client.sessions.create({ message });
    }

    const key = "approval:" + JSON.stringify(scope) + ":" + catalogKey;
    const resume =
      decision && who
        ? z
            .object({
              sessionId: z.string(),
              ids: z.array(z.string()),
              calls: z.array(z.string()).optional(),
              expires: z.number().min(Date.now()),
            })
            .parse(unseal(who.tenant, key, decision.ticket))
        : null;

    if (decision && !resume) {
      return fail(403);
    }

    const { session, delivery } = resume
      ? await (async () => {
          const session = client.sessions.attach(resume.sessionId);
          if (!decision?.allow) {
            await session.end();

            return { session, delivery: null };
          }

          return {
            session,
            delivery: await session.respond(
              resume.ids.map((interactionId) => ({
                interactionId,
                optionId: "approve",
              })),
            ),
          };
        })()
      : await startTurn();

    if (!delivery) {
      return Response.json({ reply: "Tool request cancelled." });
    }

    const complete = async (emit?: (event: unknown) => void) => {
      let waiting = false;
      try {
        const ui = new AgentUiStream();
        const textParts = new Set<string>();
        // Open tabs running the previous parser reject unknown NDJSON records.
        const timeline = req.headers.get("accept") === timelineStream;
        const visibleCalls = new Set<string>(
          timeline ? resume?.calls : undefined,
        );

        for await (const event of delivery.stream({ signal: req.signal })) {
          if (event.scope?.taskId) {
            continue;
          }

          if (event.type === "call.input" && emit) {
            const patch = await ui.append(event.data);
            if (patch) {
              emit(patch);
            }
          } else if (event.type === "call.requested") {
            const { capability, callId, input, inputError } = event.data;
            if (
              capability.name === "render_ui" &&
              !capability.remote &&
              !inputError
            ) {
              const patch = ui.requested(callId, input);
              if (patch) {
                emit?.(patch);
              }
            } else if (
              timeline &&
              capability.kind === "tool" &&
              !capability.hidden &&
              capability.name !== "render_ui"
            ) {
              visibleCalls.add(callId);
              const label = toolLabel(capability.name);
              emit?.({ activity: "tool", callId, label, state: "requested" });
            }
          } else if (event.type === "call.started") {
            const { callId } = event.data;
            if (visibleCalls.has(callId)) {
              emit?.({ activity: "tool", callId, state: "running" });
            }
          } else if (event.type === "call.settled") {
            const { callId, outcome } = event.data;
            ui.settle(callId, outcome === "completed");
            if (visibleCalls.delete(callId)) {
              emit?.({
                activity: "tool",
                callId,
                state: outcome === "completed" ? "completed" : "failed",
              });
            }
          } else if (event.type === "content.delta" && emit) {
            const { kind, partId, delta } = event.data;
            if (kind === "text") {
              textParts.add(partId);
            } else if (kind !== undefined) {
              textParts.delete(partId);
              if (timeline && kind === "reasoning") {
                emit({ activity: "thinking" });
              }
            }

            if (textParts.has(partId)) {
              emit({ partId, delta });
            }
          }
        }

        // Replay the same delivery through Eve's reducer for canonical text and approvals.
        const result = await delivery.result({ signal: req.signal });
        if (
          who &&
          result.status === "awaiting-input" &&
          result.interactions.length &&
          result.interactions.every((i) => i.request.kind === "approval")
        ) {
          const ticket = seal(who.tenant, key, {
            sessionId: result.sessionId,
            calls: [...visibleCalls],
            ids: result.interactions.map((i) => i.interactionId),
            expires: Date.now() + 300_000,
          });

          waiting = true;

          return Response.json(
            {
              approval: {
                ticket,
                prompts: result.interactions.map((i) => i.request.prompt),
              },
            },
            { headers: { "Cache-Control": "no-store" } },
          );
        }

        if (result.status !== "completed") {
          return fail(502);
        }

        const reply = ui.result?.props.text ?? result.reply?.trim();
        if (!reply) {
          return fail(502);
        }

        return Response.json(
          ui.result ? { reply, kind: "reply", ready: true } : { reply },
          {
            headers: { "Cache-Control": "no-store" },
          },
        );
      } finally {
        if (!waiting) {
          // Let the client unlock the validated result while Eve retires the session.
          waitUntil(session.end().catch(() => undefined));
        }
      }
    };

    return await respond(req, started, prewarmed, complete);
  } catch {
    return fail(502);
  }
}
