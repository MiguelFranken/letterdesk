import Link from "next/link";

import {
  disconnectInstagram,
  loginInstagram,
  refreshInstagram,
  setInstagramRecovery,
} from "@/app/actions/channel-actions";
import { Button } from "@letterdesk/ui/components/button";

import { SettingsPanel } from "../shared";

const feedback = new Map([
  [
    "recovery-received",
    "Checked recent incoming messages and saved missing texts.",
  ],
  [
    "recovery-noText",
    "No eligible incoming texts found in recent conversations.",
  ],
  ["recovery-quiet", "Meta returned no recent conversations."],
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
  if (status.startsWith("recovery-")) {
    return (
      feedback.get(status) ?? checkResult(status.slice("recovery-".length))
    );
  }

  const results = status.split(".").map(checkResult);
  if (results.length !== 3 || !results.every(Boolean)) {
    return feedback.get(status);
  }

  return (
    "Renewal — " +
    results[0] +
    " Webhooks — " +
    results[1] +
    " Inbox — " +
    results[2]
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
    recovering: boolean;
  } | null;
  ready: boolean;
  workspace: string;
  status?: string;
}) {
  const connected = channel?.enabled;
  const notice = connectionNotice(typeof status === "string" ? status : "");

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
          of the latest incoming message.{" "}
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
            <form action={refreshInstagram.bind(null, channel.version)}>
              <Button type="submit" variant="outline">
                Refresh subscription
              </Button>
            </form>
          )}
          {connected && (
            <form action={disconnectInstagram.bind(null, channel.version)}>
              <Button type="submit" variant="outline">
                Disconnect
              </Button>
            </form>
          )}
        </div>
        {connected && (
          <div className="grid gap-3 border-t pt-4">
            <h3 className="font-medium">Message recovery</h3>
            <p className="text-muted-foreground">
              Check for missed text messages every two minutes{" "}
              {process.env.CRON_SECRET
                ? "in the background"
                : "while the inbox is open"}
              . Enabling this also checks the last 30 minutes. Workspace
              automations apply.
            </p>
            <form
              action={setInstagramRecovery.bind(
                null,
                channel.version,
                !channel.recovering,
              )}
            >
              <Button type="submit" variant="outline">
                {channel.recovering ? "Disable recovery" : "Enable recovery"}
              </Button>
            </form>
          </div>
        )}
      </div>
    </SettingsPanel>
  );
}
