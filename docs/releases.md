# Production release policy

Keep database administration in the protected GitHub environment. Application builds and preview deployments must never receive the migration owner credential. The release unit is the exact Git commit, including its immutable Drizzle journal.

## Schema changes

1. Expand first. Add compatible columns, tables, indexes and grants. Test migrations on an empty database and an upgrade from the previous schema. Ensure both the current release and the candidate can still read and write.
2. Transition reads and writes. Run large backfills separately in resumable batches. Check completeness before switching reads.
3. Contract in a later release once prior requests, background workflows, retries and the rollback window have drained. Review dependencies before removing old columns or compatibility views.

## Recovery

If a check fails, keep the current deployment serving. Inspect the migration ledger and the failed job before retrying. Never edit applied SQL or mark a failing release successful by hand. Roll forward with a corrective migration if needed.

A Vercel rollback changes the application only. Confirm that the target still supports the live schema before rolling back. When it does, recheck the production domains, public docs, authentication boundary and background workflows after the traffic switch.

## Production setup

- Restrict the GitHub environment `production-migrations` to `main`. Store the direct, unpooled owner connection in its `DATABASE_URL` secret. Only the migration step receives it. Review workflow changes before merging.
- Keep automatic production aliases enabled on the Vercel Git integration. Require the GitHub check **Letterdesk production release** for production aliasing. Match the job name exactly and configure a timeout longer than the CI run. A rename requires changing both systems. Never force-promote a blocked build.
- The deployment and migration scripts verify the same Neon branch and database. Update both target checks and the smoke origin when deploying a separate installation. The production Vercel binding is a restricted runtime URL. Preview deployments receive no production secrets.
- Vercel builds while GitHub checks types, formatting, migration drift and tests. A valid but incomplete ledger lets the build finish while promotion waits. On main the protected job runs the same validation as PRs before receiving the migration URL in a single step. It rejects stale commits, locks migrations, applies pending files and verifies the full ledger, runtime privileges and projected columns. Compatible migrations can land even if the Vercel build fails. Keep the old app operable.
- After promotion, the smoke job requires the expected commit on the anonymous inbox response (401) and checks the public homepage and docs (200). A smoke failure requires investigation and does not roll back automatically. Verify the current SHA before retrying. Run `GITHUB_SHA=$(git rev-parse HEAD) node tooling/smoke.mjs` to repeat locally.

## Disposable database previews

A same-repository PR to main by an owner, member or collaborator gets one schema-only Neon branch named `preview-pr-<number>`. Each create request includes an absolute expiry of 24 hours. Updates reuse the existing branch without extending it. An update after expiration creates a fresh branch. Closing a PR requests early deletion. Neon expiration remains in effect if cleanup fails.

Keep a dedicated project-scoped `NEON_API_KEY` in the main-only `neon-previews` environment. It has administrative access inside the project. The default-branch workflow handles CI requests and verifies current PR metadata through GitHub. It matches the repository, exact head commit, branch and author association. Only trusted main code runs in the preview job. Never run PR code, accept artifacts or expose this credential to the Vercel preview. The branch contains no customer rows. The trusted base migrations populate a separate empty `letterdesk_preview` database because schema-only copies omit migration ledger rows. The regular PR suite tests candidate migrations in disposable PostgreSQL.

Use synthetic fixtures only. From a trusted checkout with the authenticated Neon CLI, run `pnpm db:preview 123` to provision or inspect a PR preview and `pnpm db:preview 123 --close` to remove it early. Public Vercel previews remain uncredentialed.
