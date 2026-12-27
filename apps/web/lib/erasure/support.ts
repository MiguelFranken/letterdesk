import type { Client } from "pg";
import { z } from "zod";

import { flushNotifications } from "../db";
import { redactMemory } from "./memory";

export async function previewConversation(
  client: Client,
  tenant: string,
  thread: string,
) {
  const { rows } = await client.query(
    "select * from public.preview_conversation_erasure($1, $2)",
    [tenant, thread],
  );

  return z
    .strictObject({
      messages: z.int().positive(),
      notes: z.int().nonnegative(),
      drafts: z.int().nonnegative(),
      revision: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .parse(rows[0]);
}

export async function eraseConversation(
  client: Client,
  tenant: string,
  thread: string,
  revision: string,
) {
  const { rows } = await client.query<{ id: unknown }>(
    "select public.erase_conversation($1, $2, $3) as id",
    [tenant, thread, revision],
  );

  if (process.env.REDIS_URL) {
    await flushNotifications(tenant);
  }

  return z.uuid().parse(rows[0].id);
}

export async function reviewConversation(
  client: Client,
  tenant: string,
  id: string,
  review: unknown,
) {
  const checkpoint = async (operation: "inspect" | "failed" | "complete") => {
    const { rows } = await client.query<{ ids: unknown }>(
      "select public.review_conversation_erasure($1, $2, $3) as ids",
      [tenant, id, operation],
    );

    return z.array(z.uuid()).nullable().parse(rows[0].ids);
  };

  await client.query("begin");
  try {
    const ids = await checkpoint("inspect");
    if (ids) {
      await redactMemory(tenant, ids, review);
      await checkpoint("complete");
    }

    await client.query("commit");
  } catch {
    await client.query("rollback");
    await checkpoint("failed");
    throw Error("Memory review incomplete");
  }
}
