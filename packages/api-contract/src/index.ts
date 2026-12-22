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
          summary: "List threads",
          description:
            "Requires threads:read. Set needsReply to true to find open threads whose latest non-failed message is inbound. Results are ordered by recent activity.",
        }),
      )
      .input(
        z.strictObject({
          ...page,
          state: state.optional(),
          needsReply: z.boolean().optional(),
        }),
      )
      .output(
        z.strictObject({
          items: z.array(summary.extend({ starter: z.string().optional() })),
          nextCursor,
        }),
      ),
    get: base
      .meta(
        openapi({
          method: "GET",
          path: "/threads/{threadId}",
          operationId: "get_thread",
          summary: "Get a thread",
          description:
            "Requires threads:read. Read the subject, delivery status and receivedDigest used to settle or reopen a thread.",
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
          summary: "Settle or reopen a thread",
          description:
            "Requires threads:write. Pass the receivedDigest from Get a thread. Set settled to false to reopen. If new mail arrived, refresh the thread before retrying.",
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
          summary: "List messages",
          description:
            "Requires messages:read. Returns up to 20 messages, newest first. Follow nextCursor to continue a truncated body at the returned character offset. Private notes are excluded.",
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
          summary: "Send a reply",
          description:
            "Requires messages:send. This queues real email to the sender of the latest unanswered inbound message. A 202 response acknowledges the queue. Check message history for delivery.",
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
          summary: "Create a draft",
          description:
            "Requires drafts:write. Use the latest unanswered inbound message ID as sourceId. The draft appears in your team inbox for review. No email is sent. An existing team draft causes a conflict.",
        }),
      )
      .input(write)
      .output(z.strictObject({ id, version: id })),
  },
};
export type LetterdeskClient = RouterContractClient<typeof contract>;
