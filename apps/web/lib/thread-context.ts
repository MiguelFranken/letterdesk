import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { messages, agentProfiles } from "@/db/schema";
import { scoped } from "./db";
import { guidance } from "./team-memory";
import { samples } from "./samples";
export async function exchange(tenant: string, thread: string, full = false) {
  const rows = await scoped(tenant, (tx) => {
    const query = tx
      .select({
        subject: full
          ? messages.subject
          : sql<string>`left(${messages.subject},512)`,
        body: full ? messages.body : sql<string>`left(${messages.body},6000)`,
        status: messages.status,
        created_at: messages.created_at,
      })
      .from(messages)
      .where(
        and(
          eq(messages.thread, thread),
          inArray(messages.status, ["received", "sent"]),
        ),
      )
      .orderBy(desc(messages.created_at), desc(messages.id));
    return full ? query : query.limit(16);
  });
  return rows.reverse();
}

export async function snapshot(
  tenant: string,
  team: string,
  thread: string,
  full = false,
) {
  const rows =
    tenant === "demo"
      ? samples.filter((m) => m.thread === thread)
      : await exchange(tenant, thread, full);
  if (!rows.some((m) => m.status === "received")) return null;
  const [profile] =
    tenant === "demo"
      ? []
      : await scoped(tenant, (tx) =>
          tx
            .select({ voice: agentProfiles.voice, facts: agentProfiles.facts })
            .from(agentProfiles)
            .where(eq(agentProfiles.teamId, team)),
        );
  return {
    profile,
    memory: tenant === "demo" ? undefined : await guidance(tenant, team),
    exchange: rows.map(({ subject, body, status, created_at }) => ({
      subject,
      body,
      at: created_at,
      from: status === "received" ? "customer" : "team",
    })),
  };
}
