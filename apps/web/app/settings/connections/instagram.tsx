import Link from "next/link";

import {
  disconnectInstagram,
  loginInstagram,
  refreshInstagram,
} from "@/app/actions/channel-actions";
import { Button } from "@letterdesk/ui/components/button";

import { SettingsPanel } from "../shared";

const feedback = new Map([
  [
    "connected",
    "Instagram connected. Send a test DM from another account to verify delivery.",
  ],
  [
    "subscribed",
    "Meta confirmed messages, standby and inbox access. Send a new test DM to verify delivery.",
  ],
  [
    "primary",
    "Meta confirmed messages and inbox access, but did not list standby. Check conversation routing in Meta.",
  ],
  [
    "unlisted",
    "Meta confirmed the app and inbox access without listing individual webhook fields.",
  ],
  [
    "missing",
    "Meta did not confirm a message subscription for this app. Check the app permissions and reconnect.",
  ],
  [
    "unreadable",
    "Meta lists the app, but the inbox access check failed. Check messaging permissions.",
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

export function InstagramSettings({
  channel,
  ready,
  workspace,
  status,
}: {
  channel: { username: string; enabled: boolean; version: string } | null;
  ready: boolean;
  workspace: string;
  status?: string;
}) {
  const connected = channel?.enabled;
  const notice = feedback.get(status ?? "");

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
      </div>
    </SettingsPanel>
  );
}
