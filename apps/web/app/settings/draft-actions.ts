"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { draftSettings } from "@/db/schema";
import { scoped } from "@/lib/db";
import { requireIdentity } from "@/lib/session";
import { list, member } from "@/lib/mcp/store";

const draftInput = z.strictObject({
  id: z.uuid(),
  version: z.uuid(),
  enabled: z.boolean(),
  instructions: z.string().trim().max(8000),
  connectorIds: z.array(z.uuid()).max(100),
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
    }),
});
export async function saveDraftSettings(input: z.infer<typeof draftInput>) {
  const who = await requireIdentity();
  if (!who.owner) throw Error("Forbidden");
  const { id, version, ...data } = draftInput.parse(input);
  const connected = await list(who);
  if (data.connectorIds.some((id) => !connected.some((s) => s.id === id)))
    throw Error("Unknown server");
  const updated = await scoped(who.tenant, async (tx) => {
    await member(tx, who, true);
    return tx
      .update(draftSettings)
      .set({ ...data, version: crypto.randomUUID() })
      .where(and(eq(draftSettings.id, id), eq(draftSettings.version, version)))
      .returning({ id: draftSettings.id });
  });
  revalidatePath("/settings", "layout");
  return !!updated.length;
}
