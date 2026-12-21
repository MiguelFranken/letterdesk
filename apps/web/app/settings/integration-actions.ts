"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireIdentity } from "@/lib/session";
import { begin, manage, changeSchema } from "@/lib/mcp/store";
const action = z.union([
  changeSchema,
  z.object({
    kind: z.literal("add"),
    name: z.string().trim().min(1).max(64),
    url: z.url().max(2048),
    direct: z.boolean(),
    scopes: z
      .array(z.string().regex(/^[\x21\x23-\x5b\x5d-\x7e]{1,128}$/))
      .max(32)
      .optional(),
    clientId: z.string().trim().max(500),
  }),
  z.object({ kind: z.literal("authorize"), id: z.uuid() }),
]);
export async function integrationAction(input: z.infer<typeof action>) {
  const who = await requireIdentity();
  if (!who.owner) throw Error("Forbidden");
  const data = action.parse(input);
  const result =
    data.kind === "add" || data.kind === "authorize"
      ? { location: await begin(who, data.kind === "add" ? data : data.id) }
      : { message: await manage(who, data) };
  revalidatePath("/");
  revalidatePath("/settings");
  return result;
}
