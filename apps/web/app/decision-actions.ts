"use server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { decisionHistory, messages, teams } from "@/db/schema";
import { requireIdentity } from "@/lib/session";
import { scoped, type Transaction } from "@/lib/db";
import { member } from "@/lib/mcp/store";
import { lockThread } from "@/lib/reply-drafts";
import { policySchema } from "@/lib/decisions/policy";
import { levels } from "@/lib/decisions/types";
import {
  policyFor,
  replacePolicy,
  lockPolicy,
  metadata,
  saveMetadata,
} from "@/lib/decisions/store";

export async function configureDecisions(
  input: unknown,
  expected: string | null,
) {
  const who = await requireIdentity();
  if (!who.owner) throw Error("Forbidden");
  const parsed = policySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const config = parsed.data;
  const result = await scoped(who.tenant, async (tx) => {
    await lockPolicy(tx, who.tenant, true);
    await member(tx, who, true);
    const current = await policyFor(tx);
    if (current.version !== expected)
      return { error: "Settings changed. Reload before editing." };
    const groups = await tx.select().from(teams);
    if (config.team !== "off" && !config.routes.length) {
      if (groups.length !== 1)
        return { error: "Select a team to handle conversations." };
      const [team] = groups;
      config.routes = [{ id: team.id, remit: team.name }];
    }
    if (config.routes.some((r) => !groups.some((g) => g.id === r.id)))
      return { error: "Unknown team." };
    if (
      current.config.tags.some(
        (old) => !config.tags.some((t) => t.id === old.id),
      )
    )
      return { error: "Archive existing tags instead of deleting them." };
    return { version: await replacePolicy(tx, who.tenant, config) };
  });
  revalidatePath("/settings", "layout");
  return result;
}

const edit = z.strictObject({
  thread: z.uuid(),
  version: z.uuid().nullable(),
  field: z.enum(["topic", "priority", "team", "settle"]),
  action: z.enum(["set", "reset", "dismiss", "accept"]),
  value: z.string().max(64).nullable(),
});

async function validSelection(tx: Transaction, field: string, value: string) {
  if (field === "priority") return levels.some((level) => level === value);
  if (!z.uuid().safeParse(value).success) return false;

  if (field === "topic") {
    const { config } = await policyFor(tx);
    return config.tags.some((tag) => !tag.archived && tag.id === value);
  }

  const [team] = await tx.select().from(teams).where(eq(teams.id, value));
  return !!team;
}

export async function editDecision(input: unknown) {
  const who = await requireIdentity();
  const { thread, field, action, version, value } = edit.parse(input);
  return scoped(who.tenant, async (tx) => {
    await lockPolicy(tx, who.tenant);
    await lockThread(tx, who.tenant, thread);
    await member(tx, who);
    const [exists] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.thread, thread))
      .limit(1);
    if (!exists) throw Error("Unknown thread");
    const current = await metadata(tx, thread);
    if (current.version !== version) return false;
    const { data } = current;
    const old = data[field];
    const before = old?.value ?? null;
    if (field === "settle" && action !== "dismiss")
      throw Error("Use settlement action");
    if (action === "reset") delete data[field];
    else if (action === "dismiss") {
      if (!old?.suggestion) return false;
      delete old.suggestion;
      if (!old.by) delete data[field];
    } else {
      const selected = action === "accept" ? old?.suggestion?.value : value;
      if (selected === undefined) return false;
      if (selected !== null) {
        const valid = await validSelection(tx, field, selected);
        if (!valid) throw Error("Invalid selection");
      }
      data[field] = { value: selected, by: "manual" };
      if (field === "topic" && data.team?.suggestion)
        delete data.team.suggestion;
    }
    await saveMetadata(tx, who.tenant, thread, data);
    await tx.insert(decisionHistory).values({
      tenantId: who.tenant,
      thread,
      actor: who.userId,
      detail: { field, action, before, after: data[field] ?? null },
    });
    return true;
  });
}
