# Letterdesk

A small, self-hosted email and Instagram inbox built with Next.js, shadcn/ui (Base UI), Neon Postgres, Resend and Vercel Workflows. Try **Explore a sample inbox** without credentials. Sample replies stay in browser memory.

## Settling conversations

Hover over a row or focus it with the keyboard to **Settle** it. On touch screens use the visible action. Expand **Settled** at the bottom of the inbox to review or reopen a thread. Search includes settled conversations. Settlement is shared across the workspace and has no effect on external mailboxes.

By default, after the first message, each new inbound follow-up triggers a paid decision via Vercel AI Gateway (TypeSafe AI Jev). This sends the conversation's subjects, message bodies and delivery states, excluding private notes and drafts. A positive decision starts a shared 60-second countdown, even when the inbox is closed. Choose **Settle** to close immediately or **×** to keep the thread open. New mail, a queued reply or manual settlement invalidates the countdown. If the decision fails, the thread stays open. Generation tasks use GPT-6 Luna.

Self-hosted installations must run `pnpm db:migrate` before deploying this version. The workspace_settlements table records a digest of the received message IDs at settlement. A new received ID in the same thread automatically returns it to the inbox, even for delayed mail. Duplicate deliveries and outgoing status changes leave it settled. The demo keeps these changes in memory.

## Inbox intelligence and automatic drafts

Workspace owners can configure each decision under **Settings → Inbox intelligence**. Topic and priority start off. Choose suggestions for review or automatic updates. Define tags by describing when to use them. Both can run on the first message. Only follow-ups qualify for settlement.

Use **Conversation details** in the top-right toolbar to review suggestions or override a value. Manual values stay in place until you restore automation. Editing the policy invalidates pending decisions and timers.

Under **Reply agent → Automatic drafts**, choose a team, enable drafting, set guidance and select allowed read-only connectors. Each enabled team gets a separate Luna draft for review. Drafting never sends email. Run history is available on the same page.

Instagram groups incoming messages for two seconds and prepares an idle Eve session during that window. Drafting starts on schedule even if preparation fails. A follow-up supersedes pending work, requests cancellation of active Eve sessions and starts a fresh draft covering the unanswered messages since the last sent reply. The chat shows queued, writing, delayed and failure states for the current team. Earlier attempts cannot publish after a replacement is queued.

The inbound workflow persists work with each message. A bridge startup failure returns HTTP 503 so senders must retry with the same event ID. Resend imports resume pending work on replay. No scheduled poller or cron secret is required.

Migration 0015 preserves draft settings and run history. During a rolling upgrade the previous release can use temporary compatibility views. Once the new release is serving traffic and old workflows have drained, run [finish-drafting.sql](packages/database/scripts/finish-drafting.sql) as the migration role. Rolling back to the old code afterwards requires restoring the views first.

### Local model evaluations

Run `pnpm run eval` from the repository root with `AI_GATEWAY_API_KEY` or a fresh `VERCEL_OIDC_TOKEN` in your shell or `apps/web/.env.local`. To refresh development credentials in a linked checkout, use `vercel env pull apps/web/.env.local --environment=development` after backing up any local overrides. Use `pnpm --filter @letterdesk/web test:jev` or `pnpm --filter @letterdesk/web test:agent` for one suite.

Each full run makes nine paid model calls before any retries. The live Vitest config refuses CI and Vercel environments. Ordinary tests and coverage exclude these files. All examples in `apps/web/tests/live` are synthetic. Jev uses the production classifier. Writing tests exercise the production model, instructions and reply schema through the AI SDK without executing tools, starting an Eve session or accessing a mailbox. Use integration tests for session authorization and persistence.

After upgrading from a version that assigned conversations to teams, run [finish-routing.sql](packages/database/scripts/finish-routing.sql) once the new inbox is live and previous workers have drained. It removes obsolete assignment fields from settings and thread metadata while preserving decision history.

## Run locally

Use Node.js 24+, pnpm 10 and a disposable Postgres database. Install with `pnpm install --frozen-lockfile`. Use a private operator shell for provisioning. Never give the web process migration credentials.

1. Export a direct administrator `DATABASE_URL`. Run `pnpm db:migrate` to apply the checked-in Drizzle migrations. For Neon use a direct endpoint and verify-full TLS.
2. Set `LETTERDESK_DATABASE_URL` to the same database using login `letterdesk_runtime` and a new 64-character hexadecimal password from `openssl rand -hex 32`. The app supports a pooled endpoint. Run `pnpm db:setup-runtime` as administrator to create the role and grant limited access. Keep the role separate from the table owner.
3. Generate independent `BETTER_AUTH_SECRET` and `VAULT_KEY` values using the same random command once per secret. Back up the vault key securely. Changing it without re-encrypting existing settings makes them unreadable.
4. Register in the app, confirm your email and create a team. For optional operator provisioning, set `OWNER_EMAIL`, `OWNER_NAME`, `OWNER_PASSWORD` (12–128 characters) and `WORKSPACE_NAME` in the operator shell. Run `pnpm db:provision` to create a workspace and its first owner. Repeat with a different email for another workspace.
5. Put only the runtime variables from `apps/web/.env.example` in `apps/web/.env.local` or Vercel. Set `BETTER_AUTH_URL` to the exact origin without a trailing slash. Start with `pnpm dev`. Keep production secrets out of previews. Set a new password under Settings → Account.

## Teams and email

Set the app-level `RESEND_API_KEY` and `LETTERDESK_FROM` to a sending key and verified sender address. Invitations and confirmations use these settings. Customer replies keep using the encrypted workspace channel. React Email renders the HTML and Resend receives a plain-text alternative.

For upgrades, coordinate the app release with `pnpm db:migrate` and `pnpm db:setup-runtime`. The new membership policies require the updated session lookup. Existing members start in a team named after the workspace. Previously unverified accounts receive a verification link on their next sign-in. Confirm within one hour and sign in again.

Each account belongs to one workspace and one team at a time. Teams are organizational groups sharing all conversations and notes in that workspace. Use separate workspaces for private inboxes. Owners invite from Settings → Teams, revoke pending invitations, rename teams, move a member into a new or existing team, or remove access. Removing the last member of a group removes that group and its pending invitations. The owner cannot be removed.

Invites expire after 24 hours and require the invited address. Register or sign in from the invitation link, then choose Join team. If you confirm in another tab, reopen the invitation there or paste the included code. Each workspace allows ten pending invitations and up to twenty invitations per hour.

## Workspace

Run the commands below from the repository root. pnpm manages the workspace and Turborepo runs tasks across its packages.

`apps/web` (`@letterdesk/web`) is the Next.js application. Keep inbox workflows, authentication, runtime database access and app layout here. Use `pnpm --filter @letterdesk/web add <dependency>` for app dependencies. Reserve `pnpm add -Dw` for repository tooling.

For Vercel, set Root Directory to `apps/web` and include source files outside the root directory so the build can read the shared workspace packages. Use the Next.js preset with the default install and build commands. The app owns `vercel.json`.

### Production migrations

The `@letterdesk/database` package owns the schema, migration journal, grant scripts and deployment checks. Existing `pnpm db:*` commands work from the repository root. Keep the migration-owner URL exclusively in the main-only GitHub environment `production-migrations` as `DATABASE_URL`. Vercel uses `LETTERDESK_DATABASE_URL` as the restricted runtime login. Include runtime grants in migrations and update `packages/database/scripts/runtime.sql` for fresh installations.

Follow the [release and preview runbook](docs/releases.md) when configuring the required Vercel Deployment Check. Production promotion depends on this project setting. Never edit applied migration files.

`packages/emails` owns the React Email templates for verification, team invitations and customer replies. Import `renderMail` and `renderReply` from `@letterdesk/emails`. Delivery and credentials stay in `apps/web`.

`packages/ui` owns reusable primitives, shared theme tokens and class merging. Import individual components with `import { Button } from "@letterdesk/ui/components/button"`. Keep this package independent of app imports and server configuration. Next.js transpiles its TypeScript directly. The app imports `@letterdesk/ui/theme.css` once in `app/globals.css`.

- Run `pnpm exec shadcn add <component> --cwd packages/ui --dry-run` to preview a primitive. Remove `--dry-run` to install it.
- Use `pnpm --filter @letterdesk/ui add <dependency>` for UI dependencies and `pnpm --filter @letterdesk/ui check-types` to check the package alone.
- See [architecture and database review](docs/architecture.md) for module ownership, event handlers and query measurements.
- Run `pnpm format` to apply Oxc fixes and `pnpm check` for lint, formatting and TypeScript checks. Use `pnpm dev` for development and `pnpm build` for a cached production build.
- Run `pnpm test:coverage` for a fresh test run including disposable PostgreSQL. Integration and coverage tasks bypass Turbo caching.

## Code quality

Run `pnpm lint` for Oxlint and `pnpm format:check` for Oxfmt. Use `pnpm lint:fix` for automatic lint fixes and `pnpm format` to format the repository. CI checks both without modifying files. Keep generated Drizzle history and the pnpm lockfile under their respective generators.

## Testing

Install dependencies with `pnpm install --frozen-lockfile`. No application credentials or running app are required.

| Command                 | Scope                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:unit`        | Pure logic, validation, signatures and email rendering. No Docker required.                                               |
| `pnpm test:watch`       | Rerun affected unit tests during development.                                                                             |
| `pnpm test:integration` | Real PostgreSQL, Better Auth, server actions, webhook handlers and simulated provider calls.                              |
| `pnpm test`             | Both Vitest projects.                                                                                                     |
| `pnpm test:coverage`    | Both projects with V8 coverage and thresholds for libraries, API routes and actions. Open `apps/web/coverage/index.html`. |

For integration tests, start Docker locally. Vitest creates one disposable PostgreSQL 17 container per run, publishes a random loopback port, applies the migrations twice, and provisions the restricted runtime role. The first run may download the image. Tests use generated credentials and independent workspaces. The container is removed at teardown. A missing Docker daemon fails the run. Never supply production database URLs for tests.

Put new `*.test.ts` files in `apps/web/tests/unit` or `apps/web/tests/integration`. Use the tenant fixture for database tests and mock outbound requests. GitHub Actions also checks schema drift, TypeScript and the production build.

## Upgrade the original inbox

Rehearse on an isolated database copy first. Use `pnpm db:migrate --rolling` for the one-time cutover from the single mailbox. This installs temporary compatibility views limited to the original tenant. Prepare the runtime role and run `pnpm db:provision --legacy` with the original INBOX_ADDRESS, RESEND_API_KEY and applicable LETTERDESK_BRIDGE_SECRET or RESEND_WEBHOOK_SECRET, plus the operator and encryption values above. This claims the original workspace once and encrypts the channel settings.

After validating sign-in and mail routing on the new deployment, execute packages/database/scripts/finish-rollout.sql as migration owner before provisioning other tenants. This removes the old view names and temporary global uniqueness indexes. Earlier builds cannot read the renamed mail tables. Keep deployments using the shared password retired.

## Upgrading to channels and MCP connectors

Migration 0011 renames tables and columns in place. Schedule the migration and app switch together because previous builds cannot use the renamed tables. Drain pending OAuth attempts before switching or restart those attempts afterward. Copy the existing encryption secret from `CONNECTOR_KEY` to `VAULT_KEY` without changing its value. Run `pnpm db:migrate` with the direct administrator connection. Check the existing mailbox at `/settings/channels` and MCP permissions at `/settings/connectors` before resuming traffic.

## Channels

In Settings, the owner sets a verified Resend sender and receiving mailbox, an API key and a receiving mode. Saving checks the format. A configured channel still requires the correct provider permissions and domain setup. Delete channel removes the mailbox configuration, credentials and signature from Letterdesk. Existing conversations remain available. Remove the webhook or forwarding rule at the provider separately. Reconfiguration invalidates queued work using the old version.

- **Signed forwarding bridge** uses a sending-only key and a unique random signing secret shared with your existing processor.
- **Resend webhook** requires a full-access key and the webhook signing secret. Subscribe to email.received at the receiving URL displayed in Settings.
- **Manual import** uses a full-access key. Sync mail checks the newest 20 received messages for matching recipients.

The workspace ID in a receiving URL only selects a configuration. Signature and mailbox checks determine whether to accept mail. Unqualified webhook URLs resolve only to the original workspace. The generic webhook adapter is a placeholder.

For Instagram direct messages, follow the [Instagram setup and verification guide](docs/instagram.md). Resend and Instagram can run independently in the same workspace.

Add future adapters to apps/web/lib/channels/catalog.ts. Provide a server-side schema, field mapping, public summary and provider client following resend.ts. Use channelStore for versioned, authenticated encryption scoped to the tenant and adapter. Never pass the private config to client components or workflow arguments.

## Access and testing

Better Auth email/password accounts have one workspace membership per user. Only owners can change channels. Runtime mail, notes, settlements and channels use Postgres row-level security with transaction-local workspace scope. Derive this scope from the signed-in user for every server action. Test with `pnpm typecheck`, `pnpm db:check`, `pnpm test` and `pnpm build`. CI runs the restricted-role and simulated delivery tests on disposable Postgres.

The handler acknowledges after Workflow accepts the event. Steps retrieve mail, deduplicate on provider ID and link replies via In-Reply-To. Outgoing mail uses the stored reply UUID as a Resend idempotency key. Sent means provider acceptance. Inspect failed or stuck jobs in Vercel Workflows and verify Resend delivery before resending. A crash between saving a pending reply and starting the workflow can require manual recovery.

## Scope

One mailbox and one Instagram professional account per workspace. No attachment downloads or bulk historical sync. The inbox pages summaries and loads conversation history on demand. Search and summary aggregation still scan matching workspace data. Concurrent or out-of-order imports can split threads. Message text remains in Postgres until removed by the operator.

MIT licensed.

## Optional signed bridge

Use the bridge receiving URL in Settings. Configure a unique signing secret of at least 32 characters on both services. Bridge mode skips reading sent mail. A reply referencing only an outbound Message-ID may start a new thread.

Send JSON containing string fields id (provider email ID), recipient, sender (both lowercase addresses), subject, text, createdAt (ISO timestamp) and nullable messageId and parent (RFC Message-ID and In-Reply-To). Pass the current Unix time in milliseconds as X-Bridge-Time and the lowercase hex HMAC-SHA256 of `timestamp + "." + rawBody` as X-Bridge-Signature. The receiver accepts five minutes of skew and returns 204 after inserting or deduplicating. Retry using the same provider ID and a fresh signature. No attachments or automatic replies.

## Inbox updates

Run `pnpm db:migrate` before switching traffic. Link the Letterdesk Upstash Redis store to the web project and redeploy with the server-only `REDIS_URL` (TLS TCP, `rediss://`). Set `BETTER_AUTH_URL` to the exact browser origin. Plain Next.js development servers without WebSocket upgrades can leave Redis unset and refresh manually.

```mermaid
flowchart LR
  A[Scoped write] --> B[Neon transaction and pending revision]
  B -->|After commit| C[Upstash Redis Stream]
  C -->|Blocking XREAD| D[Vercel WebSocket hub]
  D -->|Change signal| E[Active inbox]
  E -->|Typed oRPC read| F[Drizzle and Neon]
```

Redis carries hashed audience identifiers. The stream is partitioned by environment and database, trimmed to roughly 4,096 entries and shared by readers on each active server instance. Every instance follows its own cursor. Reconnecting browsers compare a durable workspace and team revision after subscribing, so trimming cannot prevent catch-up. Failed writes to Redis leave pending revisions for workflow retry or the next connection. Use the scoped transaction helper for application writes. Direct SQL updates to tracked tables advance revisions but need a subsequent flush or reconnect for delivery.

The browser never polls the inbox. During outages it reconnects with backoff. Focus and network recovery let a disconnected inbox catch up, and Refresh remains available. The release smoke test uses `/api/inbox/revision` to verify the deployed commit. Hidden tabs and tabs idle for five minutes pause updates. Incoming messages still require the configured webhook or bridge. For integration tests use Docker, or set `LETTERDESK_TEST_REDIS_URL` to a development Redis URL to replace the Redis container. PostgreSQL remains disposable.

## Interface

See [the design system](DESIGN.md) for screen states, theme tokens, navigation and accessibility checks.

## Internal notes

Select **Internal note**, type your message and select the up arrow (**Add note**). New notes use the signed-in author’s name. Each conversation has separate in-memory reply and note drafts. Switching conversations defaults to Reply.

Run `pnpm db:migrate` before updating. Private notes live in `workspace_notes`. Merge them only when rendering history. Keep replies, quoting, inbox previews, settlement and any Needs reply logic based solely on customer mail. Demo notes stay in memory.

## Reply agent

Run the app with `pnpm --filter @letterdesk/web dev --hostname 127.0.0.1 --port 3284` and set `BETTER_AUTH_URL=http://127.0.0.1:3284` in `apps/web/.env.local`. Use a migrated local database with the runtime role. Next starts Eve alongside the app.

- Link the repo to the intended Vercel project. Run `vercel env pull` into a temporary private file and refresh only `VERCEL_OIDC_TOKEN` in the app's local env file. Preserve the local database settings. Refresh when the token expires.
- Generate a server-only `LETTERDESK_EVE_SECRET` with `openssl rand -hex 32`. The app and its Eve channel must share this value. Set it separately per environment.
- To try real Luna calls on the sample inbox, enable `LETTERDESK_DEMO_AGENT=1` only on a loopback development server. Open **Explore a sample inbox → Agent → Draft a reply**. Demo context comes from the original fixtures. Simulated replies stay in the browser.
- Signed-in requests read the latest 16 received or sent messages (up to 6,000 characters each) under tenant scope and include up to four previous drafting turns. Each request starts a separate Eve session. The agent has no built-in mail delivery tool. Review external tool permissions before connecting any service. Copy, review and send replies manually.
- Requests send thread text and drafting prompts through Vercel AI Gateway to OpenAI GPT-6 Luna and incur model usage. The limit is ten requests per minute per workspace. Review provider and workflow retention before enabling live customer data. Automated tests mock the agent.

Workspace owners can edit facts and writing examples separately for each team in Settings → Reply agent. Eve loads these with the current thread and the operator’s browser timezone for each request. Internal notes are excluded.

Workspace owners manage shared accounts under **Settings → Connectors**. See [MCP configuration, access and release checks](docs/mcp.md) before upgrading. The naming migration preserves existing workspace grants and tool permissions.

Vercel Agent Runs emits execution metadata. The [trace policy](apps/web/agent/instrumentation/otel.ts) only enables input and output capture for channel runs in development. This is separate from model and workflow retention.

## Developer API and remote MCP

See [integration setup, scopes and examples](docs/api.md).

### Team memory

Connect a private Vercel Blob store with `BLOB_READ_WRITE_TOKEN` to enable learning. Keep production storage separate from previews. Owners can review, add, edit and erase the shared text under Settings → Reply agent → Memory. Explicit instructions take precedence. At 12,000 characters, shorten the document to resume learning.

After provider acceptance, inbox replies and their available draft (up to 12,000 characters each) go through AI Gateway for one optional reusable lesson. This incurs model usage. Unchanged suggestions, API sends, notes and demo activity are excluded. The comparison uses the draft available in the editor, so reopening a saved edit can change the baseline. The workflow carries encrypted draft context. Private Blob holds team text and up to 100 message IDs for deduplication. Review generated lessons for accuracy and personal information. A failed read leaves drafting available, and conflicting writes skip learning to protect newer edits.
