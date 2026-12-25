import Link from "next/link";
import { useState } from "react";

import {
  disconnectInstagram,
  loginInstagram,
  refreshInstagram,
} from "@/actions/settings/channels";
import { useRefreshSettings } from "@/hooks/use-settings";
import { Button } from "@letterdesk/ui/components/button";

import { SettingsPanel } from "../shared";

const feedback = new Map([
  [
    "connected",
    "Instagram connected. Send a test DM from another account to verify delivery.",
  ],
  [
    "unverified",
    "Could not verify the subscription. Check Meta permissions and try again.",
  ],
  ["cancelled", "Login cancelled. Your settings are unchanged."],
  [
    "selection",
    "Select exactly one professional Instagram account in Meta and try again.",
  ],
  ["failed", "Connection failed. Check your Meta permissions and try again."],
  ["changed", "The connection changed. Disconnect before switching accounts."],
  [
    "disconnected",
    "Instagram disconnected. Existing conversations are still available.",
  ],
  [
    "revoked",
    "Disconnected locally. Remove Letterdesk in Meta to stop webhook delivery.",
  ],
]);

const checks = new Map([
  ["active", "The production URL is subscribed to messages and standby."],
  ["inactive", "Check the Instagram callback URL and activation in Meta."],
  ["renewed", "Meta accepted the subscription request."],
  ["basic", "Meta accepted only the basic message subscription."],
  ["subscribed", "Messages and standby are listed."],
  ["primary", "Only messages are listed. Check Meta conversation routing."],
  ["missing", "No message subscription found for this app."],
  ["unknown", "Meta did not identify the subscribed app."],
  ["unlisted", "Meta lists the app without individual fields."],
  [
    "readable",
    "Inbox access confirmed. Send a new test DM to verify delivery.",
  ],
  ["empty", "Meta returned no visible conversations."],
  ["format", "Unexpected response format."],
  ["unavailable", "Check unavailable. Try again."],
]);

function checkResult(code: string) {
  if (/^graph[0-9]{1,10}$/.test(code)) {
    return "Meta error " + code.slice(5) + ".";
  }

  return checks.get(code);
}

function connectionNotice(status: string) {
  const results = status.split(".").map(checkResult);
  if (results.length !== 4 || !results.every(Boolean)) {
    return feedback.get(status);
  }

  return (
    "Renewal — " +
    results[0] +
    " Webhooks — " +
    results[1] +
    " Inbox — " +
    results[2] +
    " Callback — " +
    results[3]
  );
}

export function InstagramSettings({
  channel,
  ready,
  workspace,
  status,
}: {
  channel: {
    username: string;
    enabled: boolean;
    version: string;
  } | null;
  ready: boolean;
  workspace: string;
  status?: string;
}) {
  const connected = channel?.enabled;
  const refresh = useRefreshSettings();
  const [result, setResult] = useState(status);
  const notice = connectionNotice(result ?? "");

  async function update(action: (version: string) => Promise<string>) {
    if (!channel) {
      return;
    }

    try {
      setResult(await action(channel.version));
      refresh("channels");
    } catch {
      setResult("failed");
    }
  }

  return (
    <SettingsPanel>
      <div className="grid gap-4 p-5">
        <h2 className="font-medium">
          {connected
            ? "@" + channel.username
            : "Connect a professional account"}
        </h2>
        <p className="text-muted-foreground">
          Everyone in {workspace} with inbox access can read new direct
          messages. Workspace automations apply. You can reply within 24 hours
          of the latest incoming message. If Meta asks you to select a Facebook
          Page, choose only the Page linked to this Instagram account.{" "}
          <Link
            className="underline underline-offset-4"
            href="/privacy-policy#instagram"
            target="_blank"
          >
            How we use Instagram data
          </Link>
        </p>
        {!ready && <p>Instagram login is not configured on this deployment.</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="flex flex-wrap gap-2">
          <form action={loginInstagram}>
            <Button type="submit" disabled={!ready}>
              {connected ? "Reconnect Instagram" : "Connect Instagram"}
            </Button>
          </form>
          {connected && (
            <form action={() => update(refreshInstagram)}>
              <Button type="submit" variant="outline">
                Refresh subscription
              </Button>
            </form>
          )}
          {connected && (
            <form action={() => update(disconnectInstagram)}>
              <Button type="submit" variant="outline">
                Disconnect
              </Button>
            </form>
          )}
        </div>
      </div>
    </SettingsPanel>
  );
}
