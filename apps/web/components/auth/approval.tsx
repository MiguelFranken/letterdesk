"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { z } from "zod";

import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";

const permissions: Record<string, string> = {
  "threads:read": "Read conversation subjects and status",
  "messages:read": "Read email content and addresses",
  "drafts:write": "Create unsent drafts for your team",
  offline_access: "Keep access when you are away",
};

export function Approval({
  login,
  workspace,
}: {
  login: boolean;
  workspace?: string;
}) {
  const query = useSearchParams();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(data: FormData) {
    setBusy(true);
    try {
      const res = await fetch(
        login ? "/api/auth/sign-in/email" : "/api/auth/oauth2/consent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            oauth_query: location.search.slice(1),
            ...(login
              ? { email: data.get("email"), password: data.get("password") }
              : { accept: data.get("decision") === "allow" }),
          }),
        },
      );

      if (!login && res.status === 401) {
        location.replace("/oauth/login" + location.search);

        return;
      }

      const body = z.object({ url: z.string() }).parse(await res.json());
      if (!res.ok || !body.url) {
        throw Error();
      }

      location.assign(body.url);
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" action={submit}>
      {login ? (
        <>
          <Input required name="email" placeholder="Email" type="email" />
          <Input
            required
            name="password"
            placeholder="Password"
            type="password"
          />
          <Button type="submit" disabled={busy}>
            Sign in
          </Button>
        </>
      ) : (
        <>
          <p className="break-all">
            Allow {query.get("redirect_uri")} to access {workspace}?
          </p>
          <p className="break-all text-muted-foreground">
            Client {query.get("client_id")}
          </p>
          <ul>
            {query
              .get("scope")
              ?.split(" ")
              .map((s) => (
                <li key={s}>{permissions[s] ?? s}</li>
              ))}
          </ul>
          <p>
            Only approve apps you trust. Messages may contain sensitive customer
            information.
          </p>
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={busy || !workspace}
              name="decision"
              value="allow"
            >
              Allow
            </Button>
            <Button
              type="submit"
              disabled={busy}
              variant="outline"
              name="decision"
              value="deny"
            >
              Deny
            </Button>
          </div>
        </>
      )}
      {error && (
        <p role="alert">
          Could not complete authorization. Check your credentials or restart
          the connection.
        </p>
      )}
    </form>
  );
}
