import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { messages, agentProfiles } from "@letterdesk/database/schema";

import { scoped } from "../db";
import type { Transaction } from "../db";
import { samples } from "../inbox/samples";
import { guidance } from "./memory";

async function exchange(tx: Transaction, thread: string, full: boolean) {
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

  const rows = await (full ? query : query.limit(16));

  return rows.reverse();
}

export async function snapshot(
  tenant: string,
  team: string,
  thread: string | null,
  full = false,
) {
  // Membership is already checked. Fetch team guidance alongside the exchange.
  const memory = tenant === "demo" ? undefined : guidance(tenant, team);
  const { rows, profile } =
    tenant === "demo"
      ? { rows: samples.filter((m) => m.thread === thread), profile: undefined }
      : await scoped(
          tenant,
          async (tx) => {
            const rows =
              thread === null ? [] : await exchange(tx, thread, full);

            const [profile] = await tx
              .select({
                voice: agentProfiles.voice,
                facts: agentProfiles.facts,
              })
              .from(agentProfiles)
              .where(eq(agentProfiles.teamId, team));

            return { rows, profile };
          },
          "snapshot",
        );

  if (thread !== null && !rows.some((m) => m.status === "received")) {
    return null;
  }

  const lastReply = rows.findLastIndex((row) => row.status === "sent");

  return {
    profile,
    memory: await memory,
    exchange: rows.map(({ subject, body, status, created_at }, index) => ({
      awaitingReply: index > lastReply && status === "received",
      subject,
      body,
      at: created_at,
      from: status === "received" ? "customer" : "team",
    })),
  };
}
