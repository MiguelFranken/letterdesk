"use client";
import { useState } from "react";
import { scopes } from "@letterdesk/api-contract";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { issue } from "./access-actions";
export function KeyForm() {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (key)
    return (
      <div className="space-y-3">
        <p>Save this secret now. You will only see it once.</p>
        <code className="block break-all select-all">{key}</code>
        <Button type="button" onClick={() => setKey("")}>
          Done
        </Button>
      </div>
    );
  return (
    <form
      className="space-y-3"
      action={async (data) => {
        setBusy(true);
        try {
          setKey(await issue(data));
        } catch {
          setError(true);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Input
        required
        maxLength={80}
        name="name"
        placeholder="Integration name"
      />
      {scopes.map((s) => (
        <label key={s} className="block">
          <input
            type="checkbox"
            name="scope"
            value={s}
            defaultChecked={s === "threads:read"}
          />{" "}
          {s}
        </label>
      ))}
      <p>
        Keys expire in 90 days. Grant messages:send only to integrations trusted
        to send customer email.
      </p>
      {error && <p role="alert">Choose a name and at least one permission.</p>}
      <Button type="submit" disabled={busy}>
        Create key
      </Button>
    </form>
  );
}
