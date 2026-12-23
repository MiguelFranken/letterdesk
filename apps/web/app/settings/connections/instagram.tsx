import Link from "next/link";

import {
  disconnectInstagram,
  loginInstagram,
} from "@/app/actions/channel-actions";
import { Button } from "@letterdesk/ui/components/button";

import { SettingsPanel } from "../shared";

const feedback = new Map([
  [
    "connected",
    "Instagram connected. New direct messages will appear in the inbox.",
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
