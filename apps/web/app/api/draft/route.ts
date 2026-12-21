import { Client } from "eve/client";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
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

async function exchange(tenant: string, thread: string) {
  const rows = await scoped(tenant, (tx) =>
    tx
      .select({
        subject: sql<string>`left(${messages.subject},512)`,
        body: sql<string>`left(${messages.body},6000)`,
        status: messages.status,
      })
      .from(messages)
      .where(
        and(
          eq(messages.thread, thread),
          inArray(messages.status, ["received", "sent"]),
        ),
      )
      .orderBy(desc(messages.created_at), desc(messages.id))
      .limit(16),
  );
  return rows.reverse();
}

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
    ? await exchange(who.tenant, thread)
    : samples.filter((m) => m.thread === thread);
  if (!rows.some((m) => m.status === "received")) return fail(404);
  if (!(await allowed(who?.tenant ?? "local-demo"))) return fail(429);
  const message = JSON.stringify({
    exchange: rows.map(({ subject, body, status }) => ({
      subject,
      body,
      from: status === "received" ? "customer" : "team",
    })),
    history,
    request,
  });
  try {
    const client = new Client({
      baseUrl,
      auth: { bearer },
      redirect: "manual",
    });
    const { session, delivery } = await client.sessions.create({ message });
    try {
      const result = await delivery.result();
      if (result.status !== "completed" || !result.reply?.trim())
        return fail(502);
      return Response.json(
        { reply: result.reply.trim() },
        { headers: { "Cache-Control": "no-store" } },
      );
    } finally {
      await session.end().catch(() => undefined);
    }
  } catch {
    return fail(502);
  }
}
