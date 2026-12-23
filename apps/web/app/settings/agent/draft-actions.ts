"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { scoped } from "@/lib/db";
import { list, member } from "@/lib/mcp/store";
import { requireIdentity } from "@/lib/workspace/session";
import { draftSettings } from "@letterdesk/database/schema";
import { timeZone } from "@letterdesk/database/time-zone";

const draftInput = z.strictObject({
  id: z.uuid(),
  version: z.uuid(),
  enabled: z.boolean(),
  instructions: z.string().trim().max(8000),
  connectorIds: z.array(z.uuid()).max(100),
  zone: timeZone,
});

export async function saveDraftSettings(input: z.infer<typeof draftInput>) {
  const who = await requireIdentity();
  if (!who.owner) {
    throw Error("Forbidden");
  }

  const { id, version, ...data } = draftInput.parse(input);
  if (data.connectorIds.length) {
    const connected = new Set((await list(who)).map((server) => server.id));
    if (data.connectorIds.some((id) => !connected.has(id))) {
      throw Error("Unknown server");
    }
  }

  const updated = await scoped(who.tenant, async (tx) => {
    await member(tx, who, true);

    return tx
      .update(draftSettings)
      .set({ ...data, version: crypto.randomUUID() })
      .where(and(eq(draftSettings.id, id), eq(draftSettings.version, version)))
      .returning({ version: draftSettings.version });
  });

  revalidatePath("/settings", "layout");

  return updated[0]?.version ?? null;
}
