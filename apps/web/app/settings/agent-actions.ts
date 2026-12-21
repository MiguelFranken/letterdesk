"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireIdentity } from "@/lib/session";
import { scoped } from "@/lib/db";
import { agentProfiles, agentServers } from "@/db/schema";
import { begin } from "@/lib/mcp/store";

const schema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("profile"),
    team: z.uuid(),
    voice: z.string().max(20000),
    facts: z.string().max(20000),
  }),
  z.object({
    kind: z.literal("connect"),
    team: z.uuid(),
    name: z.string().trim().min(1).max(64),
    url: z.url().max(2048),
    clientId: z.string().trim().max(500),
  }),
  z.object({ kind: z.literal("remove"), team: z.uuid(), id: z.uuid() }),
]);
export async function updateAgent(input: z.infer<typeof schema>) {
  const who = await requireIdentity();
  if (!who.owner) throw Error("Forbidden");
  const data = schema.parse(input);
  if (data.kind === "connect")
    return begin(
      who.tenant,
      who.userId,
      data.team,
      data.name,
      data.url,
      data.clientId,
    );
  if (data.kind === "profile") {
    const { voice, facts } = data;
    await scoped(who.tenant, (tx) =>
      tx
        .insert(agentProfiles)
        .values({ tenantId: who.tenant, teamId: data.team, voice, facts })
        .onConflictDoUpdate({
          target: [agentProfiles.tenantId, agentProfiles.teamId],
          set: { voice, facts },
        }),
    );
  } else {
    await scoped(who.tenant, (tx) =>
      tx
        .delete(agentServers)
        .where(
          and(eq(agentServers.id, data.id), eq(agentServers.teamId, data.team)),
        ),
    );
  }
  revalidatePath("/settings");
  return null;
}
