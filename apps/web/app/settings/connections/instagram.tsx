"use client";

import { useState, useTransition } from "react";
import type { FormEvent } from "react";

import { configureInstagram } from "@/app/actions/channel-actions";
import type { InstagramSummary } from "@/lib/channels/instagram";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { CopyValue } from "@letterdesk/ui/patterns/clipboard/copy-value";

import { SettingsPanel } from "../shared";

const credentials = [
  ["accessToken", "Instagram user access token"],
  ["appSecret", "App secret for webhook signatures"],
  ["verifyToken", "Webhook verify token"],
] as const;

export function InstagramSettings({
  channel,
  endpoint,
}: {
  channel: InstagramSummary | null;
  endpoint: string;
}) {
  const [pending, start] = useTransition();
  const [status, setStatus] = useState("");
  const [account, setAccount] = useState(channel?.accountId ?? "");
  const stored = account === channel?.accountId;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setStatus("");
    start(async () => {
      try {
        const version = await configureInstagram(data);
        if (!version) {
          setStatus(
            "Check the account ID and credentials, or reload if the settings changed.",
          );

          return;
        }

        for (const input of form.querySelectorAll<HTMLInputElement>(
          'input[type="password"]',
        )) {
          input.value = "";
        }

        setStatus(
          data.has("enabled")
            ? "Account verified. Check webhook delivery in Meta."
            : "Saved with Instagram disabled.",
        );
      } catch {
        setStatus("Couldn’t save. Check the Instagram token and try again.");
      }
    });
  }

  return (
    <SettingsPanel>
      <form onSubmit={save}>
        <fieldset disabled={pending} className="grid min-w-0 gap-5 p-5">
          <input type="hidden" name="version" value={channel?.version ?? ""} />
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="size-4"
              name="enabled"
              defaultChecked={channel?.enabled}
            />
            Enable Instagram
          </label>
          <p className="text-muted-foreground">
            Use Instagram Login with a Business or Creator account. New direct
            messages are visible throughout this workspace. Text replies are
            available for 24 hours after the latest incoming message.
          </p>
          <label className="grid gap-2">
            Instagram professional account ID
            <Input
              required
              name="accountId"
              inputMode="numeric"
              pattern="[0-9]+"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
            />
          </label>
          {credentials.map(([name, label]) => (
            <label key={name} className="grid gap-2">
              {label}
              <Input
                required={!stored}
                name={name}
                type="password"
                autoComplete="new-password"
                placeholder={stored ? "Saved · leave blank to keep" : undefined}
              />
            </label>
          ))}
          <p className="text-muted-foreground">
            Choose a random verify token of 16–128 letters, digits, underscores
            or hyphens. Enable and save, then use the same token and callback
            URL in Meta. Subscribe the app and account to messages.
          </p>
          <CopyValue value={endpoint} label="Copy callback URL" />
          <div className="flex items-center gap-3">
            <Button type="submit">
              {pending ? "Saving…" : "Save changes"}
            </Button>
            <span role="status">{status}</span>
          </div>
        </fieldset>
      </form>
    </SettingsPanel>
  );
}
