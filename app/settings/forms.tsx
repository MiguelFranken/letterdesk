"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { configure } from "../actions";
import type { Connection, Mode } from "@/lib/connectors/catalog";

export function ResendSettings({
  connection,
  base,
  tenant,
}: {
  connection: Connection | null;
  base: string;
  tenant: string;
}) {
  const [mode, setMode] = useState<Mode>(connection?.mode ?? "webhook");
  const [status, setStatus] = useState("");
  const [copied, copy] = useState(false);
  const [busy, run] = useTransition();
  const router = useRouter();
  const endpoint =
    base +
    "/api/webhooks/" +
    (mode === "bridge" ? "bridge" : "resend") +
    "?workspace=" +
    tenant;
  const stored = connection?.mode === mode && connection.hasSecret;
  return (
    <form
      method="post"
      className="mt-5 grid gap-4 text-ui"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        run(async () => {
          setStatus("");
          try {
            if (!(await configure(data))) {
              setStatus(
                "Check the mailbox, key and signing secret. Reload if settings changed elsewhere.",
              );
              return;
            }
            for (const input of form.querySelectorAll<HTMLInputElement>(
              "input[type=password]",
            ))
              input.value = "";
            setStatus("Changes saved");
            router.refresh();
          } catch {
            setStatus("Couldn’t save changes. Sign in again and retry.");
          }
        });
      }}
    >
      <input type="hidden" name="version" value={connection?.version ?? ""} />
      <label className="flex items-center gap-2 font-medium">
        <input
          className="size-4"
          type="checkbox"
          name="enabled"
          defaultChecked={connection?.enabled ?? true}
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
            defaultValue={connection?.address}
            required
          />
        </label>
        <label className="grid gap-2">
          API key
          <Input
            name="apiKey"
            type="password"
            autoComplete="new-password"
            placeholder={connection ? "Saved · leave blank to keep" : "re_…"}
            required={!connection}
          />
        </label>
      </div>
      <label className="grid gap-2">
        Receive messages
        <select
          name="mode"
          className="h-10 rounded-md border border-input bg-elevated px-3 sm:h-9"
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as Mode);
            copy(false);
            setStatus("");
          }}
        >
          <option value="webhook">Resend webhook</option>
          <option value="bridge">Signed forwarding bridge</option>
          <option value="manual">Manual import</option>
        </select>
      </label>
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
            <div className="flex items-center gap-2 rounded-md border bg-background p-2">
              <code className="flex-1 text-xs wrap-anywhere">{endpoint}</code>
              <Button
                type="button"
                aria-label="Copy URL"
                size="icon"
                variant="ghost"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(endpoint);
                    copy(true);
                  } catch {
                    setStatus("Select the URL to copy it manually.");
                  }
                }}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
            </div>
          </div>
          <label className="grid gap-2">
            Signing secret
            <Input
              key={mode}
              name="secret"
              type="password"
              autoComplete="new-password"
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
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span role="status">{status}</span>
        <Button disabled={busy} type="submit">
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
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
            const response = await fetch("/api/auth/change-password", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...Object.fromEntries(new FormData(form)),
                revokeOtherSessions: true,
              }),
            }).catch(() => null);
            if (response?.ok) form.reset();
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
