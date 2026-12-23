"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireIdentity } from "@/lib/workspace/session";
import { scoped } from "@/lib/db";
import { agentProfiles } from "@/db/schema";

const schema = z.object({
  kind: z.literal("profile"),
  team: z.uuid(),
  voice: z.string().max(20000),
  facts: z.string().max(20000),
});
export async function updateAgent(input: z.infer<typeof schema>) {
  const who = await requireIdentity();
  if (!who.owner) throw Error("Forbidden");
  const data = schema.parse(input);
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
  revalidatePath("/settings", "layout");
  return null;
}
