# Erasure operations

Keep `LETTERDESK_ERASURE_ENABLED` unset until the audit migration, restricted
grants, audit writes, history, erasure tests and production storage bindings
have been verified. Enable only on the intended production deployment. Confirm
the owner control is available without submitting it during rollout. Disabling
the flag stops new self-service requests. Existing fences and work remain.

## Workspace deletion

A five-minute owner sign-in and explicit confirmation register a request.
Postgres serializes the fence against in-flight scoped transactions. A send
already accepted upstream cannot be recalled. The worker receives only
workspace and request UUIDs. It revokes connected subscriptions, deletes the
private workspace memory prefix including former teams and checks for an
empty listing. The final transaction removes local records and verifies
absence before recording completion. User identities remain independent of
the workspace. Provider mail, DMs and independently managed sender accounts
are outside this operation. Ask the administrator to remove manually configured
Resend webhooks and revoke provider-side keys. Do not delete original messages.

Use a protected operator connection to check outstanding work after requests,
workflow alerts or a restore. Limit access to authorized operators. In a
tenant-scoped transaction set `app.tenant_id` to the verified workspace UUID
for roles subject to RLS. Check for both failed and stalled pending rows.

```sql
SELECT tenant_id, id, status, reason, attempts, subscriptions_removed,
       memory_removed, updated
FROM public.erasure_requests
WHERE status <> 'completed'
ORDER BY updated;
```

Record the request UUID in the verified case. For `queue_failed`, inspect
Workflow admission. For `subscription_failed`, verify the affected installation
and resolve provider access with the owner. For `blob_failed`, verify the
private store binding and its permissions. A missing Blob configuration is
an unresolved failure. For `store_failed`, inspect migration, grant and
constraint checks. Escalate unresolved work to the service owner. Never remove
the fence or report completion manually.

Run the following commands under `apps/web` from the exact deployed revision
in a protected environment. Use the same restricted runtime database, private
Blob store, Redis namespace, vault and provider bindings as that deployment.
Verify the target before running. Retry an existing workspace request only.

```sh
pnpm exec tsx db/erasure.ts resume "$WORKSPACE" "$REQUEST"
```

Retries use completed checkpoints. An interrupted external request can have
succeeded before the checkpoint. Reconcile the provider state if a repeated
revocation fails. Check the completed row, absence of the tenant and its Blob
prefix, and the matching audit outcome before notifying the requester.
The worker never flushes the shared Redis stream.

## Verified individual requests

Verify identity, authority and the exact workspace and thread UUIDs in the
protected support case. Include non-members and disconnected accounts in this
process. Do not infer a channel from historical records or select conversations
by address. Escalate ambiguous requests before proceeding. No channel-wide
operation is available.

Use a dedicated operator login with schema usage and EXECUTE on
`public.preview_conversation_erasure`, `public.erase_conversation` and
`public.review_conversation_erasure` only. Supply this connection as
`ERASURE_OPERATOR_URL` using verified TLS. Never give the application this
login or grant membership in the function owner role. Confirm the runtime
and operator connections target the same database.

```sh
pnpm exec tsx db/erasure.ts preview "$WORKSPACE" "$THREAD"
pnpm exec tsx db/erasure.ts erase "$WORKSPACE" "$THREAD" "$REVISION"
pnpm exec tsx db/erasure.ts inventory "$WORKSPACE"
```

Review the counts and scope before supplying the preview revision. A stale
preview fails. The erase transaction returns a request UUID, removes the scoped
correspondence and its local derivatives, advances inbox revisions and prevents
replay using workspace-specific provider digests. The UUID and digests block
recreation for the remaining lifetime of that workspace. A genuinely new DM
may start a new thread. The request remains in review and ordinary memory
reads and writes pause for this workspace until every review is resolved.

Inspect every listed private memory document through approved operator access.
The recent IDs are a deduplication window and cannot establish lesson
provenance. Confirm attribution with the owner and remove only affected
material. If uncertain, leave the review open and escalate. Preserve unrelated
guidance verbatim. In an encrypted temporary location outside the repository,
prepare an owner-readable JSON array with one object per current document.
Each object contains `team` (UUID), `revision` (inventory ETag) and `text`
(the reviewed final text). Use an empty array only for an empty inventory.
Never paste contents into logs, tickets or command arguments.

```sh
pnpm exec tsx db/erasure.ts review "$WORKSPACE" "$REQUEST" "$PRIVATE_REVIEW_FILE"
```

The command checks every revision, applies conditional writes, removes scoped
message IDs from the deduplication window, checks the resulting inventory and
clears temporary review IDs on completion. If interrupted or conflicting,
repeat inventory and review against the latest versions. Dispose of the
temporary file and confirm the audit outcome and any separate provider or
backup obligations before closing the case.

See [retention and recovery](retention.md) for the operator expiry procedure,
the processor inventory and the restore checklist.
