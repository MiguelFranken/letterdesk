import { oc, type RouterContractClient } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";

export const scopes = [
  "threads:read",
  "messages:read",
  "drafts:write",
  "messages:send",
  "threads:write",
] as const;
export type Scope = (typeof scopes)[number];
export const agentScopes = scopes.slice(0, 3);
const id = z.uuid();
const status = z.enum(["received", "pending", "sent", "failed"]);
const state = z.enum(["open", "settled"]);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const summary = z.strictObject({
  id,
  subject: z.string(),
  lastActivityAt: z.iso.datetime(),
  latestStatus: status,
  state,
  needsReply: z.boolean(),
});
const parent = { threadId: id };
const page = {
  cursor: z.string().max(512).optional(),
  limit: z.number().int().min(1).max(50).default(20),
};
const nextCursor = z.string().nullable();
export const replyText = z.string().trim().min(1).max(30000);
const write = z.strictObject({
  ...parent,
  sourceId: id,
  text: replyText,
  requestId: id.describe("Reuse this UUID when retrying the same request"),
});
const base = oc.errors({
  UNAUTHORIZED: {},
  FORBIDDEN: {},
  NOT_FOUND: {},
  CONFLICT: {},
  BAD_REQUEST: {},
  TOO_MANY_REQUESTS: {},
  SERVICE_UNAVAILABLE: {},
});
export const contract = {
  threads: {
    list: base
      .meta(
        openapi({
          method: "GET",
          path: "/threads",
          operationId: "list_threads",
          summary: "List conversations by recent activity (threads:read)",
        }),
      )
      .input(
        z.strictObject({
          ...page,
          state: state.optional(),
          needsReply: z.boolean().optional(),
        }),
      )
      .output(z.strictObject({ items: z.array(summary), nextCursor })),
    get: base
      .meta(
        openapi({
          method: "GET",
          path: "/threads/{threadId}",
          operationId: "get_thread",
          summary: "Read status and settlement precondition (threads:read)",
        }),
      )
      .input(z.strictObject(parent))
      .output(summary.extend({ receivedDigest: digest })),
    setSettled: base
      .meta(
        openapi({
          method: "PATCH",
          path: "/threads/{threadId}/settlement",
          operationId: "setSettled",
          summary: "Settle or reopen at a received snapshot (threads:write)",
        }),
      )
      .input(
        z.strictObject({
          ...parent,
          receivedDigest: digest,
          settled: z.boolean(),
        }),
      )
      .output(z.strictObject({ settled: z.boolean() })),
  },
  messages: {
    list: base
      .meta(
        openapi({
          method: "GET",
          path: "/threads/{threadId}/messages",
          operationId: "list_messages",
          summary: "Read email history newest first (messages:read)",
        }),
      )
      .input(z.strictObject({ ...parent, ...page }))
      .output(
        z.strictObject({
          items: z.array(
            z.strictObject({
              id,
              status,
              subject: z.string(),
              sender: z.string(),
              recipient: z.string(),
              createdAt: z.iso.datetime(),
              body: z.string(),
              offset: z.number(),
              truncated: z.boolean(),
            }),
          ),
          nextCursor,
        }),
      ),
    reply: base
      .meta(
        openapi({
          method: "POST",
          path: "/threads/{threadId}/replies",
          successStatus: 202,
          operationId: "reply",
          summary:
            "Queue a reply to the latest inbound message (messages:send)",
        }),
      )
      .input(write)
      .output(z.strictObject({ id, status })),
  },
  drafts: {
    create: base
      .meta(
        openapi({
          method: "POST",
          path: "/threads/{threadId}/drafts",
          successStatus: 201,
          operationId: "create_draft",
          summary: "Save an unsent suggestion for human review (drafts:write)",
        }),
      )
      .input(write)
      .output(z.strictObject({ id, version: id })),
  },
};
export type LetterdeskClient = RouterContractClient<typeof contract>;
