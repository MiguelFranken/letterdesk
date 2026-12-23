# Instagram direct messages

Each workspace can connect one Instagram professional account alongside Resend. The callback URL selects a workspace, so use a dedicated Meta app for that workspace. Everyone with inbox access can read incoming DMs. Existing workspace automations, team drafting, API access and retention apply. Review these settings before subscribing.

## Connect a workspace

1. Deploy the web app through the [release process](releases.md). This adapter uses the existing channels and messages tables, runtime database role, VAULT_KEY and BETTER_AUTH_URL. Check that the callback URL uses the public HTTPS production origin.
2. In [Meta for Developers](https://developers.facebook.com/apps/), configure Instagram API with Instagram Login. Use an Instagram Business or Creator account and grant `instagram_business_basic` and `instagram_business_manage_messages`. Confirm that connected tools may access messages. Check app roles, tester invitations, access level and review requirements in the dashboard before accepting live traffic. See [Meta’s Instagram API collection](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api).
3. Generate an Instagram user access token for this account. Use the professional account’s numeric `user_id` from `GET https://graph.instagram.com/v25.0/me?fields=user_id` with the token as a Bearer credential. Keep IDs as strings. Use the app secret that signs Instagram webhook payloads and generate an independent verify token with `openssl rand -hex 32`. Keep credentials in a password manager.
4. Sign in as owner and confirm the workspace name. Open Settings → Channels → Instagram. Enter the ID and credentials, enable and save. Letterdesk checks the token against the account ID. This check alone does not establish message permissions or webhook delivery.
5. Copy the full callback URL including `?workspace=…` into the Instagram webhook settings. Enter the same verify token and verify the callback. Subscribe to `messages`. Ensure the account also subscribes to this app, using `POST https://graph.instagram.com/v25.0/{account-id}/subscribed_apps?subscribed_fields=messages` with the Instagram Bearer token if needed. Confirm the subscription with GET on the same edge. Never put access tokens in callback URLs.
6. Send a unique text from an authorized second test account. Confirm exactly one conversation in the correct workspace, then reply once from Letterdesk. Verify receipt in Instagram, no inbound echo, and a second incoming DM in the same conversation. Check that the Resend channel still shows its original status.

## Operations

- Record the token expiry and rotate before it expires. Token refresh is manual. Leave unchanged credentials blank when saving the same account. Changing the account requires all credentials. Saving invalidates previously queued sends.
- Only new one-to-one messages are imported. Attachments have a placeholder. Sender labels use scoped Instagram IDs. Native outbound messages, edits, deletions and history are not synchronized.
- Letterdesk sends plain text within the [standard 24-hour window](https://developers.facebook.com/docs/messenger-platform/send-messages/%23limits/) and checks it again at delivery. After an ambiguous failure, inspect Instagram before retrying manually. The workflow claims a send once to avoid duplicate DMs.
- If verification fails, check the exact workspace URL, enabled flag and verify token. For POST 401, check the signing secret and signature header. For accepted callbacks without messages, check the account and recipient IDs and event type. Keep callback query parameters and payloads out of shared logs.
- To disconnect, disable and save in Letterdesk, unsubscribe in Meta and revoke the token. Disabling preserves stored configuration and existing conversations. Verify incoming events are rejected and queued replies no longer send.
