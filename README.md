# Letterdesk

A small, self-hosted email inbox built with Next.js, shadcn/ui (Base UI), Neon Postgres, Resend and Vercel Workflows. Try **Explore a sample inbox** without credentials. Sample replies stay in browser memory.

## Settling conversations

Hover over a row or focus it with the keyboard to **Settle** it. On touch screens use the visible action. Expand **Settled** at the bottom of the inbox to review or reopen a thread. Search includes settled conversations. Settlement is shared across the workspace and has no effect on external mailboxes.

Run `pnpm db:migrate` before deploying this version. The thread_settlements table records a digest of the received message IDs at settlement. A new received ID in the same thread automatically returns it to the inbox, even for delayed mail. Duplicate deliveries and outgoing status changes leave it settled. The demo keeps these changes in memory.

## Run locally

1. Install Node.js 24+ and pnpm 10. Run `pnpm install --frozen-lockfile`.
2. Copy `.env.example` to `.env.local`. Generate a unique workspace password with `openssl rand -hex 32`. Set INBOX_PASSWORD and DATABASE_URL. Use an isolated development database.
3. Export a direct development DATABASE_URL in your shell and run `pnpm db:migrate`. Enable scale to zero. There are no scheduled sync jobs.
4. Run `pnpm dev`. For Vercel, import the repo with the Next.js preset, set production variables and deploy. Keep secrets out of untrusted previews.
5. Run `pnpm test`, `pnpm typecheck` and `pnpm build` before contributing. Optional project skills can be restored with `npx skills@latest install` if supported by your CLI. See [skills-lock.json](skills-lock.json) for sources. The installed Workflow package includes documentation in `node_modules/workflow/docs`.

## Database changes

Edit [the typed Drizzle schema](db/schema.ts), then run `pnpm db:generate --name describe_change`. Review the SQL and commit it together with the generated snapshot and journal. Never edit an applied migration. The initial migration uses IF NOT EXISTS to adopt the matching pre-Drizzle messages table. Verify legacy schemas before adoption.

CI checks for missing migrations and runs migrations twice on temporary Postgres. For releases, apply reviewed, backward-compatible migrations with `pnpm db:migrate` using a direct DATABASE_URL before deploying dependent code. Only the migration process needs that direct connection for its session lock. The app can use pooled Neon HTTP. Builds and previews do not migrate production. Apply destructive changes in a later release once older code no longer needs those columns.

## Connect one mailbox

Set INBOX_ADDRESS to a verified sending and receiving address. Set RESEND_API_KEY to a dedicated key with access to retrieve received emails and send replies. Redeploy after configuration changes. A full-access key can access your whole Resend team. Use a separate test account for development.

- **Manual sync** checks the newest 20 received messages across the account and imports matching mail. It does not change DNS or webhook settings. Use Refresh after a workflow runs.
- **Automatic intake** requires a spare webhook slot. Add a new Resend endpoint for `email.received` at `https://your-host/api/webhooks/resend`. Set RESEND_WEBHOOK_SECRET to that endpoint's signing secret, redeploy and replay missed events. Leave existing endpoints intact. The route returns 503 when unconfigured and 401 for invalid signatures.
- **Send reply** sends real plain text to the displayed reply address, which may come from Reply-To. Review it carefully. Replies are never automatic. A second inbox may also reply independently.

The handler acknowledges after Workflow accepts the event. Steps retrieve mail, deduplicate on provider ID and link replies via In-Reply-To. Outgoing mail uses the stored reply UUID as a Resend idempotency key. Sent means provider acceptance. Inspect failed or stuck jobs in Vercel Workflows and verify Resend delivery before resending. A crash between saving a pending reply and starting the workflow can require manual recovery.

## Scope

Experimental single workspace, single shared password, 12-hour sessions. Use a strong random password and restrict access. No per-agent permissions, attachment downloads, bulk historical sync or Instagram yet. The inbox loads the full mailbox and is intended for small volumes. Concurrent or out-of-order imports can split threads. Message text remains in Postgres until removed by the operator.

MIT licensed.

## Optional signed bridge

Existing mail processors can POST new messages to `/api/webhooks/bridge` instead of registering another provider webhook. Set a unique random LETTERDESK_BRIDGE_SECRET of at least 32 characters on both services. Do not reuse the provider signing secret. The bridge works without a Resend API key. Configure INBOX_ADDRESS to constrain the receiving mailbox. For manual replies, configure INBOX_ADDRESS and a domain-restricted sending-only RESEND_API_KEY. Bridge mode disables manual import and skips reading sent mail. Outbound replies include the incoming Message-ID, but follow-up messages referencing only a sent Message-ID may start a new thread.

Send JSON containing string fields id (provider email ID), recipient, sender (both lowercase addresses), subject, text, createdAt (ISO timestamp) and nullable messageId and parent (RFC Message-ID and In-Reply-To). Pass the current Unix time in milliseconds as X-Bridge-Time and the lowercase hex HMAC-SHA256 of `timestamp + "." + rawBody` as X-Bridge-Signature. The receiver accepts five minutes of skew and returns 204 after inserting or deduplicating. Retry using the same provider ID and a fresh signature. No attachments or automatic replies.

## Inbox updates

An active authenticated tab checks a private revision endpoint every 30 seconds in webhook or bridge mode. The check reads message IDs and statuses and returns one digest. New mail and delivery changes trigger a refresh. This approach targets small mailboxes. A pending send or import uses a four-second interval for up to 30 seconds. Checks stop while hidden or after five idle minutes and resume on activity or focus. An open tab never polls Resend directly. Your sender still needs to forward incoming messages to the configured endpoint.

## Interface

See [the design system](DESIGN.md) for screen states, theme tokens, navigation and accessibility checks.

## Internal notes

Select **Internal note**, enter your display name and add a team-only note. With the shared workspace login, author names are self-reported. The name is held in memory while the inbox is open. Each conversation has separate in-memory reply and note drafts. Switching conversations defaults to Reply.

Run `pnpm db:migrate` before updating. Private notes live in `conversation_notes`. Merge them only when rendering history. Keep replies, quoting, inbox previews, settlement and any Needs reply logic based solely on customer mail. Demo notes stay in memory.
