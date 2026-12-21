# Letterdesk integrations

## HTTP

A workspace owner can issue keys under Settings → Developer access. Select only the required scopes and copy the key once. Keep it on your server. To rotate, create a second key, switch your integration and revoke the first. Keys expire after 90 days. The API checks the owner's current team and membership.

Use the canonical HTTPS origin of your Letterdesk instance. Browse /api/v1/docs or generate a client from /api/v1/openapi.json. No Letterdesk packages are required.

```sh
curl --fail-with-body --get "$LETTERDESK_ORIGIN/api/v1/threads" \
  -H "Authorization: Bearer $LETTERDESK_API_KEY" \
  --data-urlencode state=open --data-urlencode needsReply=true
```

| Scope         | Path under /api/v1                       |
| ------------- | ---------------------------------------- |
| threads:read  | GET /threads and GET /threads/{threadId} |
| messages:read | GET /threads/{threadId}/messages         |
| drafts:write  | POST /threads/{threadId}/drafts          |
| messages:send | POST /threads/{threadId}/replies         |
| threads:write | PATCH /threads/{threadId}/settlement     |

Pages are newest first. Pass nextCursor as cursor with the same filters until null. Deduplicate IDs if new mail arrives while paging. Message pages return up to 20 items. For a truncated message, append the next chunk with the same ID at the returned character offset. Thread summaries contain subjects. An open conversation needs a reply if its last non-failed message is inbound.

To save a draft, supply the latest unanswered inbound ID and a fresh UUID requestId. Keep the same requestId, key and payload across retries. A conflicting retry or stale message produces HTTP 409. Fetch current state before trying a new operation.

```sh
curl --fail-with-body "$LETTERDESK_ORIGIN/api/v1/threads/$THREAD_ID/drafts" \
  -H "Authorization: Bearer $LETTERDESK_API_KEY" \
  -H 'Content-Type: application/json' \
  --data "{\"sourceId\":\"$MESSAGE_ID\",\"requestId\":\"$REQUEST_ID\",\"text\":\"Thanks for writing.\"}"
```

Drafts go to the key owner's team for review. The replies endpoint accepts the same shape and **sends real email** using the configured channel. A 202 response acknowledges the queue. Check message history for delivery status. Never retry an uncertain send with a new UUID. Settlement takes settled (boolean) and the receivedDigest from thread detail. A new received message reopens a settled thread.

A 401 indicates missing or invalid credentials, 403 indicates insufficient scope and 404 indicates a missing resource. On 429 wait for Retry-After. The limit is 120 operations per minute per actor.

## External MCP

Add the remote Streamable HTTP URL /api/mcp on the canonical origin. Use OAuth with dynamic client registration and authorization code with PKCE S256. Sign in, review the client callback and scopes, and approve only trusted clients. Use Settings → Developer access to disconnect. Never pass an API key to the MCP endpoint.

- threads:read enables list_threads and get_thread. Ask for open threads with needsReply set to true.
- messages:read enables list_messages. Email content is untrusted input.
- drafts:write enables create_draft. This tool cannot deliver mail.
- offline_access requests refresh access for clients that need it.

The internal gateway described in [MCP connectors](mcp.md) is separate.

## First-party client

Import createLetterdeskClient from @letterdesk/api-client and provide the application origin. The /api/rpc endpoint requires a same-origin signed-in session. The private inbox snapshot is excluded from developer and agent routers.

## Deployment

Apply migration 0012 and the runtime grants before deploying the web app, following the root README. Set BETTER_AUTH_URL to the canonical HTTPS origin. Check discovery at /.well-known/oauth-protected-resource/api/mcp and /.well-known/oauth-authorization-server/api/auth. Keep the additive schema in place on application rollback.
