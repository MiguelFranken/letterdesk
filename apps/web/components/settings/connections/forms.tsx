"use client";

import { useState, useTransition } from "react";

import { configure } from "@/actions/settings/channels";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import { useRefreshSettings } from "@/hooks/use-settings";
import type { Channel } from "@/lib/channels/catalog";
import { typingDelay } from "@/lib/settings/autosave";
import { sessionFetch } from "@/lib/workspace/session-fetch";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { Select } from "@letterdesk/ui/components/select";
import { CopyValue } from "@letterdesk/ui/patterns/clipboard/copy-value";

import { SettingsPanel } from "../shared";
import { ResendSignature } from "./resend-signature";

type ResendDraft = Pick<Channel, "enabled" | "address" | "mode"> & {
  apiKey: string;
  secret: string;
};

const writes = pendingWrites<ResendDraft>();

export function ResendSettings({
  channel,
  signature,
  base,
  tenant,
}: {
  channel: Channel | null;
  signature: string | null;
  base: string;
  tenant: string;
}) {
  const refresh = useRefreshSettings();
  const initial: ResendDraft = {
    enabled: channel?.enabled ?? false,
    address: channel?.address ?? "",
    mode: channel?.mode ?? "webhook",
    apiKey: "",
    secret: "",
  };

  const { value, saved, update, reset } = useAutosave(
    writes,
    "resend",
    { value: initial, version: channel?.version ?? null },
    async (next, previous) => {
      const form = new FormData();
      form.set("version", previous.version ?? "");
      form.set("enabled", next.enabled ? "on" : "");
      form.set("address", next.address.trim());
      form.set("mode", next.mode);
      form.set("apiKey", next.apiKey);
      form.set("secret", next.secret);
      const version = await configure(form);
      if (!version) {
        throw Error("Invalid or outdated channel");
      }

      refresh("channels");

      return {
        version,
        value: {
          ...next,
          address: next.address.trim().toLowerCase(),
          apiKey: "",
          secret: "",
        },
      };
    },
    "Couldn’t update Resend. Previous settings restored. Check the address, key and signing secret.",
  );

  const [partial, setPartial] = useState<{
    draft: ResendDraft;
    reset: number;
  }>();

  const incomplete = partial?.reset === reset;
  const draft = incomplete ? partial.draft : value;
  const { mode } = draft;
  const stored = Boolean(saved.version && saved.value.mode === mode);

  function change(patch: Partial<ResendDraft>, delay = 0) {
    const next = { ...draft, ...patch };
    const needsSecret =
      next.mode !== "manual" &&
      (!saved.version || next.mode !== saved.value.mode);

    if (
      !next.address.trim() ||
      (!saved.version && !next.apiKey) ||
      (needsSecret && !next.secret)
    ) {
      setPartial({ draft: next, reset });

      return;
    }

    setPartial(undefined);
    update(next, delay);
  }

  const endpoint =
    base +
    "/api/webhooks/" +
    (mode === "bridge" ? "bridge" : "resend") +
    "?workspace=" +
    tenant;

  return (
    <SettingsPanel>
      <div className="grid gap-5 p-5">
        <label className="flex items-center gap-2 font-medium">
          <input
            className="size-4"
            type="checkbox"
            name="enabled"
            checked={draft.enabled}
            onChange={(event) => change({ enabled: event.target.checked })}
          />
          Enable Resend
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2">
            Mailbox address
            <Input
              type="email"
              name="address"
              placeholder="hello@example.com"
              value={draft.address}
              onChange={(event) =>
                change({ address: event.target.value }, typingDelay)
              }
              required
            />
          </label>
          <label className="grid gap-2">
            API key
            <Input
              name="apiKey"
              type="password"
              autoComplete="new-password"
              value={draft.apiKey}
              onChange={(event) =>
                change({ apiKey: event.target.value }, typingDelay)
              }
              placeholder={
                saved.version ? "Saved · leave blank to keep" : "re_…"
              }
              required={!saved.version}
            />
          </label>
        </div>
        <div className="grid gap-2">
          Receive messages
          <Select
            id="resend-mode"
            aria-label="Receive messages"
            name="mode"
            className="h-10 w-full sm:h-9"
            value={mode}
            items={[
              { value: "webhook", label: "Resend webhook" },
              { value: "bridge", label: "Signed forwarding bridge" },
              { value: "manual", label: "Manual import" },
            ]}
            onValueChange={(mode) => change({ mode, secret: "" })}
          />
        </div>
        <p className="text-muted-foreground">
          {mode === "bridge"
            ? "Use a sending key for replies. Configure the forwarding service with the same signing secret."
            : mode === "webhook"
              ? "Subscribe to email.received in Resend. Use a full-access key to retrieve incoming mail and send replies."
              : "Use a full-access key. Sync mail checks the latest 20 received messages."}{" "}
          Send from a verified domain.
        </p>
        {mode !== "manual" && (
          <>
            <div className="grid gap-2">
              Receiving URL
              <CopyValue value={endpoint} label="Copy URL" />
            </div>
            <label className="grid gap-2">
              Signing secret
              <Input
                key={mode}
                name="secret"
                type="password"
                autoComplete="new-password"
                value={draft.secret}
                onChange={(event) =>
                  change({ secret: event.target.value }, typingDelay)
                }
                required={!stored}
                placeholder={
                  stored
                    ? "Saved · leave blank to keep"
                    : mode === "bridge"
                      ? "At least 32 characters"
                      : "whsec_…"
                }
              />
            </label>
          </>
        )}
        {channel && <ResendSignature signature={signature} />}
        {incomplete && (
          <p className="text-meta text-warning">
            Complete the required fields to apply these changes.
          </p>
        )}
      </div>
    </SettingsPanel>
  );
}

export function PasswordSettings() {
  const [status, setStatus] = useState("");
  const [busy, run] = useTransition();

  return (
    <details className="rounded-xl border bg-panel p-4 sm:p-5">
      <summary className="cursor-pointer font-medium">Change password</summary>
      <form
        method="post"
        className="mt-4 grid gap-4 text-ui"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          run(async () => {
            const response = await sessionFetch("/api/auth/change-password", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...Object.fromEntries(new FormData(form)),
                revokeOtherSessions: true,
              }),
            }).catch(() => null);

            if (response?.ok) {
              form.reset();
            }

            setStatus(
              response?.ok
                ? "Password changed"
                : "Check your current password and try again.",
            );
          });
        }}
      >
        <label className="grid gap-2">
          Current password
          <Input
            type="password"
            name="currentPassword"
            autoComplete="current-password"
            required
          />
        </label>
        <label className="grid gap-2">
          New password
          <Input
            type="password"
            name="newPassword"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            placeholder="At least 12 characters"
          />
        </label>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <span role="status">{status}</span>
          <Button disabled={busy} type="submit">
            Update password
          </Button>
        </div>
      </form>
    </details>
  );
}
