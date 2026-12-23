# Letterdesk architecture

## Where changes belong

| Location                                          | Responsibility                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `apps/web/app`                                    | Next.js routes, authentication at the boundary, server actions and settings grouped by feature |
| `apps/web/components`                             | Inbox, conversation, agent, documentation and workspace views with application state           |
| `apps/web/lib/inbox`                              | Thread grouping, search, events, snapshots, revisions, validation and settlement               |
| `apps/web/lib/decisions`                          | Jev questions, policy, decision evaluation and persistence                                     |
| `apps/web/lib/agent` and `lib/drafts`             | Model selection, context, memory, streams and persisted draft jobs                             |
| `apps/web/agent`                                  | Eve's discovered instructions, channels, tools and telemetry                                   |
| `apps/web/lib/api`                                | Public read and write operations, opaque cursors, authorization and session-only RPC           |
| `apps/web/lib/channels` and `lib/mcp`             | Mail adapters and external tool connections respectively                                       |
| `apps/web/lib/workspace`                          | Membership, session, encrypted configuration and account mail                                  |
| `apps/web/db`                                     | Operator provisioning with application-specific encryption and channel adapters                |
| `packages/database`                               | Drizzle schema, journal, persisted types, permissions and release checks                       |
| `packages/api-contract` and `packages/api-client` | Public schemas, permissions, operations and typed transport                                    |
| `packages/emails`                                 | Account and reply rendering. Credentials and delivery stay in the app.                         |
| `packages/ui`                                     | Design tokens, controls and reusable interaction patterns. See [DESIGN.md](../DESIGN.md).      |

Keep workflow entry points in `lib/process.ts` and `lib/check-conversation.ts` stable across releases. New inbound subscribers belong in `lib/inbox/events.ts`. Creation fires before receipt for a new conversation, including an unmatched parent. Record work in the insert transaction. Pass IDs to workflows after commit. Replays look up pending work and skip subscribers. Never call models or external services while holding the thread lock.

## Database review

- **Session inbox.** Read related projections in one read-only repeatable-read transaction. Order messages by timestamp and UUID. Keep private notes and team suggestions off public routers. A revision poll still aggregates the workspace and a changed snapshot still transfers full bodies. At higher volumes, measure digest time and response size before moving to transactionally updated workspace and team revisions plus paginated thread summaries. Preserve full-body search and cross-page selection.
- **Intake, decisions and drafts.** A new conversation skips existing-thread cleanup. Job inserts return their IDs. One left join recovers queued work. Policy changes remove suggestions in one update, retaining manual clears and untouched versions. Preserve policy-before-thread lock order, lease checks and stale-result rejection. Agent context reads messages and profile in one snapshot, then accesses memory outside the transaction.
- **Public API and delivery.** Use timestamp and UUID cursors with PostgreSQL precision. Body continuation offsets count characters. The thread list still aggregates history for accurate late-mail reopening. Draft creation returns the inserted version. Delivery reads the parent through a lateral join. API key usage writes at most once per UTC day to match the date displayed in settings. Rate limits and idempotency receipts remain per operation.
- **Membership and external integrations.** Keep tenant and key session settings local to transactions. Preserve owner checks, roster locks, consent validation, grant revocation and connection version checks. Avoid loading the connector catalog when saving a draft configuration without connectors. Keep manual import ordered because earlier mail can be a later message's parent.
- **Deployment.** Migration 0016 adds three ordinary indexes. Index construction can delay writes while the migration runs. Check table size and lock waits before future large backfills. Existing indexes cover provider IDs, internet IDs, thread time, decision jobs and API rate windows.

### Local query sample

PostgreSQL 17 in an isolated Docker container, 100,000 synthetic rows per table across 100 tenant IDs, 512-character bodies, vacuum and analyze before testing. The table shows the second EXPLAIN ANALYZE execution before and after the index migration on simplified tables. These figures exclude HTTP, RLS setup, network, model calls and rendering. They illustrate index selection, not end-to-end production latency.

| Query                                      |   Before |    After | Plan after migration                |
| ------------------------------------------ | -------: | -------: | ----------------------------------- |
| Tenant messages ordered by activity and ID | 7.284 ms | 1.557 ms | Bitmap index scan on inbox_activity |
| Ordered tenant note IDs                    | 6.327 ms | 0.162 ms | Index-only scan on inbox_note_ids   |
| Queued draft by tenant and source          | 0.069 ms | 0.008 ms | Index scan on draft_replay          |

## Local checks

Run `pnpm format` to normalize imports, split declarations and insert statement spacing. Review tagged SQL manually, especially interpolated conditions, tenant scope and deterministic ordering. `pnpm check` validates formatting, lint and TypeScript including the root Oxc configs. Use `pnpm test:coverage` with Docker and `pnpm build` for offline regression checks. Paid [local evaluations](../README.md#local-model-evaluations) are opt-in.
