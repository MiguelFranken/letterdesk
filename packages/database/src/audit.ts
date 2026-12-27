import { z } from "zod";

export const denialReason = z.enum([
  "not_owner",
  "reauth_required",
  "confirmation_required",
]);

export const failureReason = z.enum([
  "blob_failed",
  "verification_failed",
  "review_required",
  "store_failed",
  "subscription_failed",
  "queue_failed",
]);

const noDetails = {
  reason: z.null(),
  affectedCount: z.null(),
};

const mutation = {
  ...noDetails,
  actorKind: z.enum(["member", "system"]),
  outcome: z.literal("success"),
};

const scope = z.enum(["workspace", "conversation"]);

export const auditDetails = z.discriminatedUnion("action", [
  z.strictObject({
    ...mutation,
    action: z.enum(["membership.add", "membership.change", "membership.remove"]),
    targetKind: z.literal("membership"),
  }),
  z.strictObject({
    ...mutation,
    action: z.enum(["invite.create", "invite.remove"]),
    targetKind: z.literal("invite"),
  }),
  z.strictObject({
    ...mutation,
    action: z.enum(["channel.create", "channel.change", "channel.remove"]),
    targetKind: z.literal("channel"),
  }),
  z.strictObject({
    ...mutation,
    action: z.enum(["key.create", "key.change", "key.revoke"]),
    targetKind: z.literal("key"),
  }),
  z.strictObject({
    ...mutation,
    action: z.enum(["connector.create", "connector.change", "connector.remove"]),
    targetKind: z.literal("connector"),
  }),
  z.strictObject({
    ...mutation,
    action: z.enum(["consent.grant", "consent.change", "consent.revoke"]),
    targetKind: z.literal("consent"),
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("access.denied"),
    actorKind: z.literal("member"),
    targetKind: z.literal("workspace"),
    outcome: z.literal("denied"),
    reason: z.literal("forbidden"),
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("scope.denied"),
    actorKind: z.enum(["api", "mcp"]),
    targetKind: z.literal("workspace"),
    outcome: z.literal("denied"),
    reason: z.literal("insufficient_scope"),
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("erasure.denied"),
    actorKind: z.literal("member"),
    targetKind: z.literal("workspace"),
    outcome: z.literal("denied"),
    reason: denialReason,
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("erasure.requested"),
    actorKind: z.literal("member"),
    targetKind: z.literal("workspace"),
    outcome: z.literal("pending"),
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("support.requested"),
    actorKind: z.literal("support"),
    targetKind: z.literal("conversation"),
    outcome: z.literal("pending"),
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("erasure.retry"),
    actorKind: z.literal("system"),
    targetKind: scope,
    outcome: z.literal("pending"),
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("erasure.failed"),
    actorKind: z.literal("system"),
    targetKind: scope,
    outcome: z.literal("failure"),
    reason: failureReason,
  }),
  z.strictObject({
    ...noDetails,
    action: z.literal("erasure.completed"),
    actorKind: z.literal("system"),
    targetKind: scope,
    outcome: z.literal("success"),
    affectedCount: z.int32().nonnegative(),
  }),
]);

export const securityEvent = z.strictObject({
    id: z.uuid(),
    occurredAt: z.date(),
    workspaceRef: z.uuid(),
    actorRef: z.string().regex(/^[0-9a-f]{64}$/),
    targetRef: z.string().regex(/^[0-9a-f]{64}$/),
    correlationId: z.uuid(),
    eventKey: z.uuid(),
    schemaVersion: z.literal(1),
    details: auditDetails,
});

export type AuditDetails = z.infer<typeof auditDetails>;
