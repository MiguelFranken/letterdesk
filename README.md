# Letterdesk

A small, self-hosted email inbox built with Next.js, shadcn/ui (Base UI), Neon Postgres, Resend and Vercel Workflows. Try **Explore a sample inbox** without credentials. Sample replies stay in browser memory.

## Run locally

1. Install Node.js 24+ and pnpm 10. Run `pnpm install --frozen-lockfile`.
2. Copy `.env.example` to `.env.local`. Generate a unique workspace password with `openssl rand -hex 32`. Set INBOX_PASSWORD and DATABASE_URL. Use an isolated development database.
3. Apply [schema.sql](schema.sql) in the Neon SQL editor. Enable scale to zero. There are no scheduled sync jobs.
4. Run `pnpm dev`. For Vercel, import the repo with the Next.js preset, set production variables and deploy. Keep secrets out of untrusted previews.
5. Run `pnpm test`, `pnpm typecheck` and `pnpm build` before contributing. Optional project skills can be restored with `npx skills@latest install` if supported by your CLI. See [skills-lock.json](skills-lock.json) for sources. The installed Workflow package includes documentation in `node_modules/workflow/docs`.

## Connect one mailbox

Set INBOX_ADDRESS to a verified sending and receiving address. Set RESEND_API_KEY to a dedicated key with access to retrieve received emails and send replies. Redeploy after configuration changes. A full-access key can access your whole Resend team. Use a separate test account for development.

- **Manual sync** checks the newest 20 received messages across the account and imports matching mail. It does not change DNS or webhook settings. Use Refresh after a workflow runs.
- **Automatic intake** requires a spare webhook slot. Add a new Resend endpoint for `email.received` at `https://your-host/api/webhooks/resend`. Set RESEND_WEBHOOK_SECRET to that endpoint's signing secret, redeploy and replay missed events. Leave existing endpoints intact. The route returns 503 when unconfigured and 401 for invalid signatures.
- **Send reply** sends real plain text to the displayed reply address, which may come from Reply-To. Review it carefully. Replies are never automatic. A second inbox may also reply independently.

The handler acknowledges after Workflow accepts the event. Steps retrieve mail, deduplicate on provider ID and link replies via In-Reply-To. Outgoing mail uses the stored reply UUID as a Resend idempotency key. Sent means provider acceptance. Inspect failed or stuck jobs in Vercel Workflows and verify Resend delivery before resending. A crash between saving a pending reply and starting the workflow can require manual recovery.

## Scope

Experimental single workspace, single shared password, 12-hour sessions. Use a strong random password and restrict access. No per-agent permissions, attachment downloads, bulk historical sync or Instagram yet. The inbox loads the full mailbox and is intended for small volumes. Concurrent or out-of-order imports can split threads. Message text remains in Postgres until removed by the operator.

MIT licensed.
