"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { begin, manage, changeSchema } from "@/lib/mcp/store";
import { asOwner } from "@/lib/workspace/audit";
import { requireIdentity } from "@/lib/workspace/session";

const action = z.union([
  changeSchema,
  z.strictObject({
    kind: z.literal("add"),
    name: z.string().trim().min(1).max(64),
    url: z.url().max(2048),
  }),
  z.object({ kind: z.literal("authorize"), id: z.uuid() }),
]);

export async function connectorAction(input: z.infer<typeof action>) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const data = action.parse(input);
    const result =
      data.kind === "add" || data.kind === "authorize"
        ? { location: await begin(who, data.kind === "add" ? data : data.id) }
        : { message: await manage(who, data) };

    revalidatePath("/inbox");

    return result;
  });
}
