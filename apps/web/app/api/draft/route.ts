import { createHash } from "node:crypto";
import { seal, unseal } from "@/lib/connectors/vault";
import { list } from "@/lib/mcp/store";
import { Client } from "eve/client";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { messages } from "@/db/schema";
import { rateLimit } from "@/db/auth";
import { db, scoped } from "@/lib/db";
import { identity } from "@/lib/session";
import { samples } from "@/lib/samples";

export const maxDuration = 90;
const input = z.strictObject({
  thread: z.string().max(64),
  demo: z.boolean(),
  server: z.union([z.uuid(), z.literal("all")]).optional(),
  decision: z
    .object({ ticket: z.string().max(12000), allow: z.boolean() })
    .optional(),
  zone: z
    .string()
    .max(80)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    })
    .default("UTC"),
  request: z.string().trim().min(1).max(2000),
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
  const expired = sql`${rateLimit.lastRequest} <= ${now - 60000}`;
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
  if (!baseUrl || !bearer || bearer.length < 32) return fail(503);
  if (
    req.headers.get("origin") !== baseUrl ||
    req.headers.get("content-type") !== "application/json"
  )
    return fail(403);
  if (Number(req.headers.get("content-length")) > 160000) return fail(413);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400);
  const { thread, demo, request, history } = parsed.data;
  const localDemo =
    demo &&
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL &&
    process.env.LETTERDESK_DEMO_AGENT === "1";
  if (demo && !localDemo) return fail(403);
  const who = localDemo ? null : await identity();
  if (!localDemo && !who) return fail(401);
  if (!demo && !z.uuid().safeParse(thread).success) return fail(400);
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
  if (!rows.some((m) => m.status === "received")) return fail(404);
  if (!(await allowed(who?.tenant ?? "local-demo"))) return fail(429);
  const selected = parsed.data.server;
  const versions =
    who && selected
      ? (await list(who))
          .filter((s) => selected === "all" || s.id === selected)
          .map((s) => s.id + ":" + s.version)
          .sort()
      : [];
  if (selected && selected !== "all" && !versions.length) return fail(409);
  const catalogKey = createHash("sha256")
    .update(versions.join(","))
    .digest("hex");
  const scope = {
    tenant: who?.tenant ?? "demo",
    team: who?.team ?? "demo",
    thread,
    userId: who?.userId ?? "demo",
    server: parsed.data.server,
  };
  const message = JSON.stringify({
    history,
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
          expires: Date.now() + 360000,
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
    if (decision && !resume) return fail(403);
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
    if (!delivery) return Response.json({ reply: "Tool request cancelled." });
    let waiting = false;
    try {
      const result = await delivery.result();
      if (
        who &&
        result.status === "awaiting-input" &&
        result.interactions.length &&
        result.interactions.every((i) => i.request.kind === "approval")
      ) {
        const ticket = seal(who.tenant, key, {
          sessionId: result.sessionId,
          ids: result.interactions.map((i) => i.interactionId),
          expires: Date.now() + 300000,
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
      if (result.status !== "completed" || !result.reply?.trim())
        return fail(502);
      return Response.json(
        { reply: result.reply.trim() },
        { headers: { "Cache-Control": "no-store" } },
      );
    } finally {
      if (!waiting) await session.end().catch(() => undefined);
    }
  } catch {
    return fail(502);
  }
}
