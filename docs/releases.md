# Production release policy

Keep database administration in the protected GitHub environment. Application builds and preview deployments must never receive the migration owner credential. The release unit is the exact Git commit, including its immutable Drizzle journal.

## Schema changes

1. Expand first. Add compatible columns, tables, indexes and grants. Test migrations on an empty database and an upgrade from the previous schema. Ensure both the current release and the candidate can still read and write.
2. Transition reads and writes. Run large backfills separately in resumable batches. Check completeness before switching reads.
3. Contract in a later release once prior requests, background workflows, retries and the rollback window have drained. Review dependencies before removing old columns or compatibility views.

## Recovery

If a check fails, keep the current deployment serving. Inspect the migration ledger and the failed job before retrying. Never edit applied SQL or mark a failing release successful by hand. Roll forward with a corrective migration if needed.

A Vercel rollback changes the application only. Confirm that the target still supports the live schema before rolling back. When it does, recheck the production domains, public docs, authentication boundary and background workflows after the traffic switch.
