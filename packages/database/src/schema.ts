import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  pgTable,
  integer,
  jsonb,
  uuid,
  text,
  timestamp,
  index,
  check,
  boolean,
  unique,
  primaryKey,
  foreignKey,
  pgPolicy,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import type { Policy, Metadata } from "./policy";

export * from "./auth";
export const tenants = pgTable("tenants", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
});

const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id);

const tenantPolicy = () =>
  pgPolicy("tenant_boundary", {
    using: sql`tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid`,
    withCheck: sql`tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid`,
  });

export const teams = pgTable(
  "teams",
  {
    tenantId: tenantId(),
    id: uuid().defaultRandom().notNull(),
    name: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique().on(t.tenantId, t.name),
    tenantPolicy(),
  ],
);

export const invitations = pgTable(
  "team_invites",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    teamId: uuid("team_id").notNull(),
    digest: text().unique().notNull(),
    email: text().notNull(),
    expires: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.teamId],
      foreignColumns: [teams.tenantId, teams.id],
    }).onDelete("cascade"),
    tenantPolicy(),
  ],
);

export const membership = pgTable(
  "membership",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    teamId: uuid("team_id").notNull(),
    owner: boolean().notNull().default(false),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.teamId],
      foreignColumns: [teams.tenantId, teams.id],
    }),
    tenantPolicy(),
    pgPolicy("personal_membership", {
      for: "select",
      using: sql`user_id=current_setting('app.user_id',true)`,
    }),
  ],
);

// Only routing metadata is searchable before a webhook has a tenant.
// The channel credentials remain behind the existing tenant boundary.
export const instagramRoutes = pgTable(
  "instagram_routes",
  {
    accountId: text("account_id").primaryKey(),
    tenantId: tenantId().unique(),
  },
  (t) => [
    tenantPolicy(),
    pgPolicy("instagram_destination", {
      for: "select",
      using: sql`${t.accountId} = current_setting('app.instagram_account',true)`,
    }),
  ],
);

export const instagramProfiles = pgTable(
  "instagram_profiles",
  {
    tenantId: tenantId(),
    accountId: text("account_id").notNull(),
    sender: text().notNull(),
    username: text().notNull(),
    picture: text(),
    refreshedAt: timestamp("refreshed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.accountId, t.sender] }),
    tenantPolicy(),
  ],
);

export const channels = pgTable(
  "channels",
  {
    tenantId: tenantId(),
    kind: text().notNull(),
    displayName: text("display_name"),
    signature: text("signature"),
    enabled: boolean().default(false).notNull(),
    config: text().notNull(),
    version: uuid().defaultRandom().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.kind] }), tenantPolicy()],
);

export const messages = pgTable(
  "workspace_messages",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    thread: uuid().notNull(),
    // null, "checking", or the ISO deadline for this incoming message.
    autoSettlement: text("auto_settlement"),
    providerId: text("provider_id"),
    internetId: text("internet_id"),
    sender: text().notNull(),
    recipient: text().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    // Snapshot when queued so retries and public history match the delivered email.
    signature: text(),
    status: text({ enum: ["received", "pending", "sent", "failed"] }).notNull(),
    created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    tenantPolicy(),
    unique("tenant_provider").on(t.tenantId, t.providerId),
    check(
      "messages_status_check",
      sql`${t.status} in ('received','pending','sent','failed')`,
    ),
    index("inbox_activity").on(t.tenantId, t.created_at, t.id),
    index("thread_time").on(t.thread, t.created_at),
    index("internet_id").on(t.internetId),
  ],
);

export type MessageRow = typeof messages.$inferSelect;

// A snapshot of incoming IDs avoids reopening on webhook retries or hiding late arrivals.
export const settlements = pgTable(
  "workspace_settlements",
  {
    tenantId: tenantId(),
    thread: uuid().notNull(),
    receivedDigest: text("received_digest").notNull(),
    settledAt: timestamp("settled_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.thread] }), tenantPolicy()],
);

// Private handoff context never enters the mail or delivery tables.
export const notes = pgTable(
  "workspace_notes",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    thread: uuid().notNull(),
    author: text().notNull(),
    body: text().notNull(),
    created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    tenantPolicy(),
    index("note_thread_time").on(t.thread, t.created_at),
    index("inbox_note_ids").on(t.tenantId, t.id),
  ],
);

export type InternalNote = Omit<
  typeof notes.$inferSelect,
  "tenantId" | "created_at"
> & {
  created_at: string;
};

export const agentProfiles = pgTable(
  "agent_profiles",
  {
    tenantId: tenantId(),
    teamId: uuid("team_id").notNull(),
    facts: text().notNull(),
    voice: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.teamId] }),
    foreignKey({
      columns: [t.tenantId, t.teamId],
      foreignColumns: [teams.tenantId, teams.id],
    }).onDelete("cascade"),
    tenantPolicy(),
  ],
);

export type ToolPolicy = {
  name: string;
  readOnly: boolean;
  reviewedRead?: boolean;
  mode: "off" | "ask" | "allow" | "chat";
};

export const mcpConnectors = pgTable(
  "mcp_connectors",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    legacyConnected: boolean("connected").default(false).notNull(),
    teamId: uuid("team_id"),
    name: text().notNull(),
    url: text().notNull(),
    config: text().notNull(),
    environment: text().notNull().default("legacy"),
    provider: text({ enum: ["connect", "direct"] })
      .notNull()
      .default("direct"),
    authType: text("auth_type").notNull().default("oauth2"),
    providerUid: text("provider_uid"),
    author: text(),
    status: text({
      enum: [
        "pending",
        "connected",
        "disabled",
        "failed",
        "reauthorization-required",
      ],
    })
      .notNull()
      .default("disabled"),
    scopes: text().array().notNull().default([]),
    tools: jsonb().$type<Array<ToolPolicy>>().notNull().default([]),
    version: uuid().defaultRandom().notNull(),
    created: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updated: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("tenant_connectors").on(t.tenantId, t.environment),
    tenantPolicy(),
  ],
);

export const connectorAudit = pgTable(
  "connector_audit",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    connectorId: uuid("connector_id").notNull(),
    actor: text().notNull(),
    event: text().notNull(),
    created: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  () => [tenantPolicy()],
);

const teamScope = () => ({
  tenantId: tenantId(),
  teamId: uuid("team_id").notNull(),
});

const scopedTeam = (t: Record<"tenantId" | "teamId", AnyPgColumn>) => [
  foreignKey({
    columns: [t.tenantId, t.teamId],
    foreignColumns: [teams.tenantId, teams.id],
  }).onDelete("cascade"),
  tenantPolicy(),
];

export const draftSettings = pgTable(
  "draft_settings",
  {
    ...teamScope(),
    id: uuid().defaultRandom().primaryKey(),
    enabled: boolean().notNull().default(true),
    instructions: text().notNull().default(""),
    connectorIds: jsonb("connector_ids")
      .$type<Array<string>>()
      .notNull()
      .default([]),
    zone: text().notNull().default("UTC"),
    version: uuid().defaultRandom().notNull(),
  },
  (t) => [...scopedTeam(t), unique().on(t.tenantId, t.teamId)],
);

export const draftRuns = pgTable(
  "draft_runs",
  {
    ...teamScope(),
    id: uuid().defaultRandom().primaryKey(),
    settingsId: uuid("settings_id").notNull(),
    // A delayed webhook can belong to a burst whose newest message is already stored.
    target: uuid(),
    session: jsonb().$type<{
      id: string;
      userId: string;
      preparedUntil?: number;
    }>(),
    version: uuid().notNull(),
    source: uuid().notNull(),
    thread: uuid().notNull(),
    status: text().notNull().default("queued"),
    started: timestamp({ withTimezone: true }).defaultNow().notNull(),
    finished: timestamp({ withTimezone: true }),
  },
  (t) => [
    ...scopedTeam(t),
    unique().on(t.tenantId, t.teamId, t.source),
    index().on(t.tenantId, t.teamId, t.started),
    index("draft_thread").on(t.tenantId, t.thread, t.teamId, t.started),
    index("draft_replay").on(t.tenantId, t.source, t.status),
  ],
);

export const drafts = pgTable(
  "reply_drafts",
  {
    ...teamScope(),
    id: uuid().defaultRandom().primaryKey(),
    source: uuid().notNull(),
    thread: uuid().notNull(),
    editedBy: text("edited_by"),
    body: text().notNull(),
    version: uuid().defaultRandom().notNull(),
  },
  (t) => [...scopedTeam(t), unique().on(t.tenantId, t.teamId, t.thread)],
);

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    teamId: uuid("team_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => membership.userId, { onDelete: "cascade" }),
    name: text().notNull(),
    hash: text().notNull().unique(),
    scopes: text().array().notNull(),
    expires: timestamp({ withTimezone: true }).notNull(),
    lastUsed: timestamp("last_used", { withTimezone: true }),
  },
  () => [
    tenantPolicy(),
    pgPolicy("verify_key", {
      for: "select",
      using: sql`hash = current_setting('app.key_hash',true)`,
    }),
  ],
);

export const apiReceipts = pgTable(
  "api_receipts",
  {
    tenantId: tenantId(),
    actor: text().notNull(),
    requestId: uuid("request_id").notNull(),
    fingerprint: text().notNull(),
    result: jsonb()
      .$type<{ id: string; version?: string; thread?: string }>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    tenantPolicy(),
    primaryKey({ columns: [t.tenantId, t.actor, t.requestId] }),
  ],
);

export const apiEvents = pgTable(
  "api_events",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    actor: text().notNull(),
    operation: text().notNull(),
    at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [tenantPolicy(), index("api_rate").on(t.tenantId, t.actor, t.at)],
);

export const decisionPolicies = pgTable(
  "decision_policies",
  {
    tenantId: tenantId().primaryKey(),
    version: uuid().defaultRandom().notNull(),
    config: jsonb().$type<Policy>().notNull(),
  },
  () => [tenantPolicy()],
);

export const threadDecisions = pgTable(
  "thread_decisions",
  {
    tenantId: tenantId(),
    thread: uuid().notNull(),
    version: uuid().defaultRandom().notNull(),
    data: jsonb().$type<Metadata>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.thread] }), tenantPolicy()],
);

export const decisionJobs = pgTable(
  "decision_jobs",
  {
    tenantId: tenantId(),
    thread: uuid().notNull(),
    source: uuid()
      .notNull()
      .references(() => messages.id),
    policy: uuid(),
    status: text().notNull(),
    attempt: uuid(),
    due: timestamp({ withTimezone: true }).defaultNow().notNull(),
    attempts: integer().default(0).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.source] }),
    index("decision_due").on(t.tenantId, t.status, t.due),
    index("decision_thread").on(t.tenantId, t.thread),
    tenantPolicy(),
  ],
);

export const decisionHistory = pgTable(
  "decision_history",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    thread: uuid().notNull(),
    source: uuid(),
    actor: text().notNull(),
    detail: jsonb().notNull(),
    created: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("decision_history_thread").on(t.tenantId, t.thread, t.created),
    tenantPolicy(),
  ],
);

// A newer invalidation supersedes any undelivered one for the same scope.
export const inboxVersions = pgTable(
  "inbox_versions",
  {
    tenantId: tenantId(),
    scope: text().notNull(),
    version: uuid().defaultRandom().notNull(),
    pending: boolean().default(true).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.scope] }),
    index("pending_inbox")
      .on(t.tenantId)
      .where(sql`pending`),
    tenantPolicy(),
  ],
);

export const securityAuditEvents = pgTable(
  "security_audit_events",
  {
    id: uuid().defaultRandom().primaryKey(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .default(sql`clock_timestamp()`)
      .notNull(),
    workspaceRef: uuid("workspace_ref").notNull(),
    actorKind: text("actor_kind").notNull(),
    actorRef: text("actor_ref").notNull(),
    action: text().notNull(),
    targetKind: text("target_kind").notNull(),
    targetRef: text("target_ref").notNull(),
    outcome: text().notNull(),
    correlationId: uuid("correlation_id").notNull(),
    eventKey: uuid("event_key").notNull(),
    schemaVersion: integer("schema_version").default(1).notNull(),
    affectedCount: integer("affected_count"),
    reason: text(),
  },
  (t) => [
    unique().on(t.workspaceRef, t.eventKey),
    index("security_history_cursor").on(
      t.workspaceRef,
      t.occurredAt.desc(),
      t.id.desc(),
    ),
    index("security_correlation").on(t.workspaceRef, t.correlationId),
    check("security_version", sql`schema_version = 1`),
    check(
      "security_refs",
      sql`actor_ref ~ '^[0-9a-f]{64}$' AND target_ref ~ '^[0-9a-f]{64}$'`,
    ),
    pgPolicy("audit_boundary", {
      using: sql`workspace_ref = nullif(current_setting('app.tenant_id', true),'')::uuid`,
    }),
  ],
);

export type SecurityAuditEvent = typeof securityAuditEvents.$inferSelect;
export * from "./erasure";

// This sealed draft comparison stays in the workspace until learning takes
// it, delivery fails, or the parent message is erased. Never send it to Workflow.
export const learningContexts = pgTable(
  "learning_contexts",
  {
    tenantId: tenantId(),
    messageId: uuid("message_id")
      .primaryKey()
      .references(() => messages.id, { onDelete: "cascade" }),
    context: text().notNull(),
  },
  () => [
    tenantPolicy(),
    pgPolicy("same_workspace_message", {
      as: "restrictive",
      for: "insert",
      withCheck: sql`exists (select from workspace_messages where id = message_id and tenant_id = learning_contexts.tenant_id)`,
    }),
  ],
);
