import { z } from "zod";

export const id = z.uuid();
export const status = z.enum(["received", "pending", "sent", "failed"]);
export const state = z.enum(["open", "settled"]);
export const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const summary = z.strictObject({
  id,
  subject: z.string(),
  lastActivityAt: z.iso.datetime(),
  latestStatus: status,
  state,
  needsReply: z.boolean(),
});

export const parent = { threadId: id };
export const page = {
  cursor: z.string().max(512).optional(),
  limit: z.number().int().min(1).max(50).default(20),
};

export const nextCursor = z.string().nullable();
export const replyText = z.string().trim().min(1).max(30_000);
export const write = z.strictObject({
  ...parent,
  sourceId: id,
  text: replyText,
  requestId: id.describe("Reuse this UUID when retrying the same request"),
});
