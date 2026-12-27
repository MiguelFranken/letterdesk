# Letterdesk retention and recovery

Reviewed 27 December 2026. Treat linkable identifiers, hashed topics and
technical metadata as personal data. See [erasure operations](erasure.md) for
the verified conversation process, review holds and workspace retries.

| Store                                                           | Retention and disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Correspondence, drafts, notes, decisions, profiles and guidance | Keep while needed for service, follow-up, claims or required records. Owners review need quarterly and after disconnect. Use verified erasure when no longer needed. Settling, disabling and disconnecting preserve history. No age-based draft expiry.                                                                                                                                                                                                                                                                                                     |
| Auth and access                                                 | Sessions last 12 hours with renewal, invites 24 hours, verification links one hour and issued API keys 90 days. Validate expiry at use. Review inactive grants and revoke unused keys. Deleting a workspace removes its access, not independent login identities.                                                                                                                                                                                                                                                                                           |
| Security history                                                | 365 days to investigate delayed reports of key abuse, compare membership changes over an annual access review and establish deletion outcomes. No message bodies or credentials. Operator expiry below.                                                                                                                                                                                                                                                                                                                                                     |
| Replay and retry                                                | Preserve receipts, event counters and delivery deduplication while needed for retries. Erasure removes attributable receipts and retains per-workspace provider digests and thread IDs to prevent reimport. Historical replaced drafts may leave an unlinked fingerprint and receipt ID. Erasing the workspace drops these. A minimal completed workspace request and opaque ID remain to block late work and support restore reconciliation.                                                                                                               |
| Realtime                                                        | Upstash receives a SHA-256 topic derived from workspace and audience only. Approximate MAXLEN 4096 limits entries, not time. Never scan or flush the shared stream for one tenant.                                                                                                                                                                                                                                                                                                                                                                          |
| Logs                                                            | Verified Pro, Observability entitlement and enabled base, Letterdesk outside the disabled-project list, zero team drains. [Runtime limits](https://vercel.com/docs/logs/runtime#limits) give Plus 30 days, viewable in 14-day slices. Standard Pro is one day. Recheck after plan, project or integration changes.                                                                                                                                                                                                                                          |
| Workflow and Eve                                                | New delivery runs carry IDs. Sealed comparison text lives in Postgres until consumption, failed delivery or parent deletion. Older runs can contain sealed drafts. [Workflow retention](https://vercel.com/docs/workflows/retention) keeps active runs, normally exposes finished Pro payloads for seven days and allows up to 96 days for removal. Metadata may persist for a year. Eve sessions can contain tool inputs and correspondence. Request run payload expiry at session end, disable trace content, retire sessions and recheck tool authority. |
| AI and tools                                                    | Jev sees bounded exchanges and policy state. Generation and learning can see drafts and guidance. Gateway transcripts are disabled and OpenAI storage is disabled for generation. [Gateway policy](https://vercel.com/docs/ai-gateway/security-and-compliance/zdr) distinguishes request metadata, prompt caches and upstream terms. No universal zero-retention claim. Review the actual serving provider, key source and connector contracts for each case.                                                                                               |
| Recovery                                                        | Neon reported 86,400 seconds of history, no snapshots and no scheduled production snapshots. Blob listing verifies active removal only. Check separately for exports, clones, backup holds and provider retention.                                                                                                                                                                                                                                                                                                                                          |

## Operator checks

Use a protected operator environment. Do not copy tokens or customer data
into logs, screenshots, issue trackers or exports. Review the inventory on
provider changes and monthly. Inspect active Workflow runs for stalled steps,
including sleeping settlement and agent sessions. Cancel affected runs where
necessary and use **Delete Data** for identified finished payloads when
required. Review traces, tools, downloads, processor obligations and legal
holds separately. Escalate unresolved copies before closing a request.

For logging checks use unique synthetic markers in test addresses, provider
errors, draft bodies and credentials. Inspect application output and platform
records separately. Inspect callback URLs, OAuth codes and state, Meta
verification query strings, stack traces and any new sinks. Request metadata
is platform-controlled, even when the application emits only fixed labels,
numeric codes and timings. Restrict dashboard access, rotate exposed secrets
and contact the platform for remediation. Do not mirror logs for cleanup.

The initial aggregate review found expired Better Auth sessions. No expired
invitations, verification challenges or keys, overdue pending sends or
day-old active draft runs were found. During monthly maintenance, count
expired sessions and remove only expired rows after checking dependencies.
Run under a restricted maintenance login with session SELECT and DELETE.
Repeat bounded batches and record counts. Never run as part of deployment.

```sql
WITH expired AS (
  SELECT id FROM public.auth_session
  WHERE expires_at <= statement_timestamp()
  ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
)
DELETE FROM public.auth_session s USING expired e
WHERE s.id = e.id AND s.expires_at <= statement_timestamp();
```

Run `SELECT * FROM public.expire_security_history()` daily under an operator
login with schema usage and explicit EXECUTE on this procedure only. Check
its UUID, cutoff and count against `public.security_expiry_runs` with the
privileged reviewer and record the receipt. Escalate missed runs. No web
role may run expiry or edit evidence. No expiry runs are part of rollout.

History requires an active owner session. Triggers cover old application
versions, onboarding and system writes as system actors when no authenticated
operation is bound. Ordinary deletion destroys the tenant pseudonym salt.
The shared runtime is trusted to manage Better Auth sessions and membership.
Compromise of that authority could impersonate a member. Database owners,
administrators and privileged backups can change grants, bypass controls or
recover old mappings. This is application-level append-only history.

## Before opening a restore

1. Keep the restored database isolated from requests, workers, provider
   callbacks, Redis and outbound delivery. Verify its timestamp, branch,
   schema, migrations, runtime grants and bindings.
2. Recover post-backup requests and outstanding reviews from the current
   controlled request store and verified case receipts. Reconcile security
   history and expiry evidence under administrator review. If the interval
   is incomplete, keep the restore offline.
3. Reapply workspace and exact thread fences first. Reconcile tombstones,
   re-run the scoped cleanup under change control, and review shared memory
   revisions against current storage. Never reuse restored credentials,
   sessions or pending send jobs. Keep provider originals intact.
4. Verify absence across active stores and access paths, preserved unrelated
   data and audit outcomes. Resume outstanding work only against the verified
   target. Record sign-off, rotate exposed credentials, invalidate caches and
   only then reopen ingress. Retire temporary copies under the same policy.
