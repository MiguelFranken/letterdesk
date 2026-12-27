import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const boundary = () =>
  pgPolicy("erasure_boundary", {
    using: sql`tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid`,
  });

// A request must survive removal of its subject. NULL thread is workspace scope.
export const erasureRequests = pgTable(
  "erasure_requests",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    thread: uuid(),
    status: text().notNull().default("pending"),
    reason: text(),
    attempts: integer().notNull().default(0),
    affected: integer().notNull().default(0),
    subscriptionsRemoved: boolean("subscriptions_removed")
      .notNull()
      .default(false),
    memoryRemoved: boolean("memory_removed").notNull().default(false),
    reviewIds: uuid("review_ids").array(),
    updated: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.tenantId, t.thread).nullsNotDistinct(),
    check(
      "erasure_status",
      sql`status in ('pending', 'failed', 'review', 'completed')`,
    ),
    boundary(),
  ],
);

export const erasedDeliveries = pgTable(
  "erased_deliveries",
  {
    tenantId: uuid("tenant_id").notNull(),
    digest: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.digest] }), boundary()],
);
