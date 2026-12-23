# Instagram direct messages

Each workspace can connect one professional Instagram account alongside Resend. An account can belong to only one workspace. Everyone with inbox access can read incoming DMs. Existing workspace automations, team drafting, API access and retention apply. Review these settings before subscribing.

## Configure the deployment

1. Create a dedicated app in [Meta for Developers](https://developers.facebook.com/apps/) with the Instagram messaging use case. Link its business portfolio and add `instagram_basic` and `instagram_manage_messages`. For testing, invite the intended account as an Instagram tester and accept in [Apps and websites](https://www.instagram.com/accounts/manage_access/). Check the dashboard for business verification, App Review and live access requirements before using real customer data.
2. In [Facebook Login for Business](https://developers.facebook.com/docs/facebook-login/facebook-login-for-business/), create a general configuration with a non-expiring system user token. Require Instagram accounts only and select the two permissions above. Register the exact public HTTPS origin from BETTER_AUTH_URL followed by `/api/instagram/callback`.
3. Configure META_APP_ID, META_LOGIN_CONFIG_ID, META_APP_SECRET and an independent random META_VERIFY_TOKEN (e.g. `openssl rand -hex 32`) as server secrets. Keep secrets and OAuth query strings out of logs. Follow the [release process](releases.md) including migration 0017. Use a separate Meta app for other environments.
4. Configure the Instagram webhook with the public origin followed by `/api/webhooks/instagram` and the matching verify token. Subscribe to `messages`. Requests are signed with the app secret. The routing table contains only the account and workspace IDs. Channel credentials remain encrypted under the tenant key.
5. As a workspace owner, open Settings → Channels → Instagram. Check the workspace name, select Connect Instagram and authorize exactly one professional account. Letterdesk exchanges the code, reads the assigned account and subscribes it to messages. Check the returned username. Reconnect after permission changes or token revocation. This configuration uses a system user token without a scheduled expiry.
6. Send a unique text from an authorized second test account. Confirm exactly one conversation in the correct workspace, then reply once from Letterdesk. Verify receipt in Instagram, no inbound echo, and a second incoming DM in the same conversation. Check that the Resend channel still shows its original status. If other apps also serve the account, check Meta conversation routing before changing anything.

## Operations

- Only new one-to-one messages are imported. Attachments have a placeholder. Sender labels use scoped Instagram IDs. Native outbound messages, edits, deletions and history are not synchronized.
- Letterdesk sends plain text within the [standard 24-hour window](https://developers.facebook.com/docs/messenger-platform/send-messages/%23limits/) and checks it again at delivery. After an ambiguous failure, inspect Instagram before retrying manually. The workflow claims a send once to avoid duplicate DMs.
- If verification fails, check the exact callback URL and verify token. For POST 401, check the signing secret and signature header. For accepted callbacks without messages, check the account and recipient IDs and event type.
- Disconnect removes the local token and route, invalidates pending replies and requests unsubscription from Meta. If the provider request fails, remove the Letterdesk integration in Meta as well. Existing conversations remain in the workspace.
