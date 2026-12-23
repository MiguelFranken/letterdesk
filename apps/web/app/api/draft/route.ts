import { createHash } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { Client } from "eve/client";
import { z } from "zod";

import { draftStream } from "@/lib/agent/stream";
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
const input = z.strictObject({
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

async function allowed(tenant: string) {
  const key = "letterdesk:draft:" + tenant;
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

const fail = (status: number) => new Response(null, { status });

export async function POST(req: Request) {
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

  const { thread, demo, request, history } = parsed.data;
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

  if (!(await allowed(who?.tenant ?? "local-demo"))) {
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

  const message = JSON.stringify({
    currentDraft: parsed.data.currentDraft,
    history: history.length ? history : undefined,
    request,
  });

  try {
    const client = new Client({
      baseUrl,
      auth: { bearer },
      headers: {
        "x-letterdesk-zone": parsed.data.zone,
        "x-letterdesk-scope": JSON.stringify({
          ...scope,
          hasDraft: !!parsed.data.currentDraft?.trim(),
          expires: Date.now() + 360_000,
        }),
      },
      redirect: "manual",
    });

    const decision = parsed.data.decision;
    const key = "approval:" + JSON.stringify(scope) + ":" + catalogKey;
    const resume =
      decision && who
        ? z
            .object({
              sessionId: z.string(),
              ids: z.array(z.string()),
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
      : await client.sessions.create({ message });

    if (!delivery) {
      return Response.json({ reply: "Tool request cancelled." });
    }

    const complete = async (emit?: (event: unknown) => void) => {
      let waiting = false;
      try {
        const ui = new AgentUiStream();
        const textParts = new Set<string>();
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
            }
          } else if (event.type === "call.settled") {
            ui.settle(event.data.callId, event.data.outcome === "completed");
          } else if (event.type === "content.delta" && emit) {
            const { kind, partId, delta } = event.data;
            if (kind === "text") {
              textParts.add(partId);
            } else if (kind !== undefined) {
              textParts.delete(partId);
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
          await session.end().catch(() => undefined);
        }
      }
    };

    if (!req.headers.get("accept")?.includes(draftStream)) {
      return await complete();
    }

    const encoder = new TextEncoder();
    let cancelled = false;
    const body = new ReadableStream({
      async start(controller) {
        const send = (event: unknown) => {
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
  } catch {
    return fail(502);
  }
}
