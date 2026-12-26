"use client";

import { Plus, KeyRound } from "lucide-react";
import { useState } from "react";

import { issue } from "@/actions/settings/access";
import { useRefreshSettings } from "@/hooks/use-settings";
import { scopes } from "@letterdesk/api-contract";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { CopyValue } from "@letterdesk/ui/patterns/clipboard/copy-value";

const descriptions = {
  "threads:read": "Read subjects and thread status",
  "messages:read": "Read email content and addresses",
  "drafts:write": "Create drafts for team review",
  "messages:send": "Send email directly to customers",
  "threads:write": "Settle and reopen conversations",
};

export function KeyForm({ empty }: { empty: boolean }) {
  const refresh = useRefreshSettings();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (key) {
    return (
      <div className="space-y-3 p-4">
        <h3 className="font-medium">Save your key now</h3>
        <p className="text-muted-foreground">
          This is the only time you can copy the secret. Store it in your
          server’s secret manager.
        </p>
        <CopyValue value={key} label="Copy API key" />
        <Button type="button" onClick={() => setKey("")}>
          Done
        </Button>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
        {empty && (
          <div className="flex flex-1 items-start gap-3 basis-56">
            <KeyRound
              size={18}
              className="mt-0.5 shrink-0 text-muted-foreground"
            />
            <div>
              <h3 className="font-medium">No API keys yet</h3>
              <p className="mt-1 text-muted-foreground">
                Create a key to connect a server or script to Letterdesk.
              </p>
            </div>
          </div>
        )}
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus />
          Create key
        </Button>
      </div>
    );
  }

  async function createKey(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    try {
      setKey(await issue(data));
      refresh("developer");
      setOpen(false);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-5 p-4 sm:p-5" onSubmit={(e) => void createKey(e)}>
      <label className="block space-y-2 font-medium">
        Key name
        <Input
          className="mt-2"
          name="name"
          required
          maxLength={80}
          placeholder="e.g. Support dashboard"
        />
      </label>
      <fieldset>
        <legend className="mb-2 font-medium">Permissions</legend>
        <div className="divide-y rounded-lg border">
          {scopes.map((s) => (
            <label
              key={s}
              className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-elevated"
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-identity"
                defaultChecked={s === "threads:read"}
                name="scope"
                value={s}
              />
              <span className="flex flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className={s === "messages:send" ? "text-warning" : ""}>
                  {descriptions[s]}
                </span>
                <code className="text-meta text-muted-foreground">{s}</code>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-destructive">
          Couldn’t create the key. Check its name and select at least one
          permission.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-muted-foreground">Expires in 90 days</p>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setError(false);
          }}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Creating…" : "Create key"}
        </Button>
      </div>
    </form>
  );
}
