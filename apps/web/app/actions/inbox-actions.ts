"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { queueReply, settle } from "@/lib/api/commands";
import { scoped } from "@/lib/db";
import { lockPolicy } from "@/lib/decisions/store";
import { lockThread } from "@/lib/drafts/store";
import { receivedDigest } from "@/lib/inbox/received-digest";
import { noteInput, settlementInput } from "@/lib/inbox/validation";
import { requireIdentity } from "@/lib/workspace/session";
import { decisionJobs, messages, notes } from "@letterdesk/database/schema";

export async function reply(
  thread: string,
  text: string,
  id: string,
  source?: string,
  original?: string,
) {
  const { tenant, team } = await requireIdentity();
  await queueReply(
    tenant,
    thread,
    id,
    text,
    z.uuid().optional().parse(source),
    { team, draft: z.string().max(30_000).optional().parse(original) },
  );

  revalidatePath("/inbox");
}

export async function setSettled(input: unknown) {
  const { tenant } = await requireIdentity();
  const {
    thread,
    settled,
    received,
    digest: expected,
  } = settlementInput.parse(input);

  const digest = expected ?? receivedDigest(received);
  const ok = await settle(tenant, thread, settled, digest);
  revalidatePath("/inbox");

  return ok;
}

export async function addNote(input: unknown) {
  const { tenant, name } = await requireIdentity();
  const data = noteInput.parse(input);
  await scoped(tenant, async (tx) => {
    const [parent] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(eq(messages.thread, data.thread), eq(messages.status, "received")),
      )
      .limit(1);

    if (!parent) {
      throw Error("Unknown thread");
    }

    await tx.insert(notes).values({ ...data, tenantId: tenant, author: name });
  });

  revalidatePath("/inbox");
}

export async function cancelAutoSettlement(source: string, deadline: string) {
  const { tenant } = await requireIdentity();
  z.uuid().parse(source);
  z.iso.datetime().parse(deadline);

  return scoped(tenant, async (tx) => {
    await lockPolicy(tx, tenant);
    const [message] = await tx
      .select({ thread: messages.thread })
      .from(messages)
      .where(eq(messages.id, source));

    if (!message) {
      return false;
    }

    await lockThread(tx, tenant, message.thread);
    const updated = await tx
      .update(messages)
      .set({ autoSettlement: null })
      .where(
        and(eq(messages.id, source), eq(messages.autoSettlement, deadline)),
      )
      .returning({ id: messages.id });

    if (!updated.length) {
      return false;
    }

    await tx
      .update(decisionJobs)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(decisionJobs.source, source),
          eq(decisionJobs.status, "scheduled"),
        ),
      );

    return true;
  });
}
