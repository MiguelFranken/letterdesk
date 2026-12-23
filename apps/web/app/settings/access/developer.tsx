import { and, eq } from "drizzle-orm";
import { ArrowUpRight, Blocks } from "lucide-react";

import { resource } from "@/lib/api/access";
import { scoped, db } from "@/lib/db";
import { requireIdentity } from "@/lib/workspace/session";
import {
  apiKeys,
  oauthConsent,
  oauthClient,
} from "@letterdesk/database/schema";
import { Button } from "@letterdesk/ui/components/button";
import { CopyValue } from "@letterdesk/ui/patterns/clipboard/copy-value";

import { revoke } from "./access-actions";
import { KeyForm } from "./key-form";

export async function Developer() {
  const who = await requireIdentity();
  const [keys, apps] = await Promise.all([
    who.owner ? scoped(who.tenant, (tx) => tx.select().from(apiKeys)) : [],
    db()
      .select({
        name: oauthClient.name,
        id: oauthConsent.clientId,
        scopes: oauthConsent.scopes,
      })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthConsent.clientId, oauthClient.clientId))
      .where(
        and(
          eq(oauthConsent.userId, who.userId),
          eq(oauthConsent.referenceId, who.tenant + ":" + who.team),
        ),
      ),
  ]);

  return (
    <div className="space-y-8 text-ui">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-reading">Connected apps</h2>
          <a
            href="/docs/mcp"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
          >
            Setup guide <ArrowUpRight size={14} />
          </a>
        </div>
        <div className="divide-y overflow-hidden rounded-xl border">
          <div className="space-y-2 bg-elevated/50 p-4">
            <p className="font-medium">MCP server URL</p>
            <CopyValue value={resource()} label="Copy MCP server URL" />
          </div>
          {!apps.length && (
            <div className="flex items-start gap-3 p-4 sm:p-5">
              <Blocks
                className="mt-0.5 shrink-0 text-muted-foreground"
                size={18}
              />
              <div>
                <h3 className="font-medium">No apps connected</h3>
                <p className="mt-1 text-muted-foreground">
                  Add the server URL to your AI assistant, then sign in and
                  approve its permissions.
                </p>
              </div>
            </div>
          )}
          {apps.map((app) => (
            <form
              key={app.id}
              action={revoke.bind(null, "app", app.id)}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0 wrap-anywhere">
                <h3 className="font-medium">{app.name || app.id}</h3>
                <p className="mt-1 text-muted-foreground">
                  {app.scopes.join(" · ")}
                </p>
              </div>
              <Button variant="outline" type="submit">
                Disconnect
              </Button>
            </form>
          ))}
        </div>
      </section>
      {who.owner && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-reading">API keys</h2>
            <a
              href="/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
            >
              API docs <ArrowUpRight size={14} />
            </a>
          </div>
          <div className="divide-y overflow-hidden rounded-xl border">
            {keys.map((k) => (
              <form
                key={k.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
                action={revoke.bind(null, "key", k.id)}
              >
                <div className="min-w-0 space-y-1 wrap-anywhere">
                  <h3 className="font-medium">{k.name}</h3>
                  <p className="text-muted-foreground">
                    {k.scopes.join(" · ")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {k.expires.getTime() < Date.now() ? "Expired" : "Expires"}{" "}
                    {k.expires.toISOString().slice(0, 10)} · Last used{" "}
                    {k.lastUsed?.toISOString().slice(0, 10) ?? "never"}
                  </p>
                </div>
                <Button type="submit" variant="outline">
                  Revoke
                </Button>
              </form>
            ))}
            <KeyForm empty={!keys.length} />
          </div>
        </section>
      )}
    </div>
  );
}
