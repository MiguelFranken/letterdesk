"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useContext, useState, useTransition } from "react";
import type { FormEvent } from "react";

import { SettingsScope } from "@/hooks/use-autosave";
import type { Panel, SettingsClient } from "@/lib/api/settings";
import { saveReceipt } from "@/lib/settings/receipt";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";

import { SettingsPanel, SettingsSection } from "../shared";

type Privacy = Extract<Panel, { section: "privacy" }>["data"];

export default function DataPrivacy({
  workspace,
  available,
  fresh,
  client,
}: Privacy & { client: SettingsClient }) {
  const scope = useContext(SettingsScope);
  const cache = useQueryClient();
  const [confirmation, setConfirmation] = useState("");
  const [signIn, setSignIn] = useState(!fresh);
  const [busy, start] = useTransition();
  const [message, setError] = useState("");

  function authenticate() {
    setError("");
    start(async () => {
      const result = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).catch(() => null);

      if (result?.ok) {
        cache.clear();
        location.replace("/login#privacy");
      } else {
        setError("Couldn’t sign out. Check your connection and try again.");
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || confirmation !== "DELETE") {
      return;
    }

    setError("");
    start(async () => {
      try {
        const receipt = await client.eraseWorkspace({ scope, confirmation });
        saveReceipt(receipt);
        cache.clear();
        location.replace("/login");
      } catch (error) {
        setConfirmation("");
        if (
          error instanceof Error &&
          "status" in error &&
          error.status === 412
        ) {
          setSignIn(true);
        } else {
          setError(
            "Couldn’t confirm the request. Reload to check access or contact support.",
          );
        }
      }
    });
  }

  return (
    <div className="space-y-8 text-ui">
      <SettingsSection title="Individual requests">
        <p className="text-muted-foreground">
          To delete a single conversation or data from a disconnected account,{" "}
          <a
            className="text-foreground underline"
            href="/privacy-policy#deletion"
            target="_blank"
            rel="noreferrer"
          >
            contact support
          </a>
          . We verify the request before removing data.
        </p>
      </SettingsSection>
      <SettingsSection title="Delete workspace">
        <SettingsPanel>
          <div className="space-y-3 p-4">
            <p className="font-medium wrap-anywhere">
              Everyone in {workspace} will lose access immediately. You can’t
              undo this.
            </p>
            <p>
              Letterdesk will delete the shared inbox, notes, drafts, AI
              history, team memory and memberships. Channels, app connections,
              API keys and invitations will stop working.
            </p>
            <p className="text-muted-foreground">
              Original emails and Instagram messages at the providers stay
              intact. Limited security records remain and backup copies expire
              separately.
            </p>
          </div>
          <div className="space-y-3 p-4">
            {!available && (
              <p>
                Self-service deletion is unavailable. Contact support to request
                deletion.
              </p>
            )}
            {available && signIn && (
              <>
                <p>
                  Sign in again to continue. Confirm deletion within five
                  minutes of signing in.
                </p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={authenticate}
                >
                  {busy ? "Signing out…" : "Sign out and sign in again"}
                </Button>
              </>
            )}
            {available && !signIn && (
              <form
                className="grid justify-items-start gap-3"
                onSubmit={submit}
              >
                <label className="grid w-full gap-1.5">
                  Type DELETE to confirm permanent deletion
                  <Input
                    required
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={6}
                    disabled={busy}
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                </label>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={busy || confirmation !== "DELETE"}
                >
                  {busy
                    ? "Requesting deletion…"
                    : "Permanently delete workspace"}
                </Button>
              </form>
            )}
            {message && (
              <p role="alert" className="text-destructive">
                {message}
              </p>
            )}
          </div>
        </SettingsPanel>
      </SettingsSection>
    </div>
  );
}
