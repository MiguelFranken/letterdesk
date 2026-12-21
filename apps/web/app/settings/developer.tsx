import { and, eq } from "drizzle-orm";
import { apiKeys, oauthConsent, oauthClient } from "@/db/schema";
import { scoped, db } from "@/lib/db";
import { requireIdentity } from "@/lib/session";
import { KeyForm } from "./key-form";
import { revoke } from "./access-actions";
import { Button } from "@letterdesk/ui/components/button";
import { resource } from "@/lib/api/access";
export async function Developer() {
  const who = await requireIdentity();
  const keys = who.owner
    ? await scoped(who.tenant, (tx) => tx.select().from(apiKeys))
    : [];
  const apps = await db()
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
    );
  return (
    <div className="space-y-6">
      <h2 className="font-semibold">Connected apps</h2>
      <p>
        Connect an MCP client using{" "}
        <code className="break-all">{resource()}</code>
      </p>
      {!apps.length && (
        <p className="text-muted-foreground">No connected apps.</p>
      )}
      {apps.map((app) => (
        <form key={app.id} action={revoke.bind(null, "app", app.id)}>
          <p>
            {app.name} · {app.scopes.join(", ")}
          </p>
          <Button type="submit" variant="outline">
            Disconnect
          </Button>
        </form>
      ))}
      {who.owner && (
        <>
          <h2 className="font-semibold">Developer keys</h2>
          <a
            className="underline"
            href="/api/v1/docs"
            target="_blank"
            rel="noreferrer"
          >
            API reference
          </a>
          {keys.map((k) => (
            <form
              key={k.id}
              className="space-y-2 border-b pb-4"
              action={revoke.bind(null, "key", k.id)}
            >
              <strong>{k.name}</strong>
              <p>{k.scopes.join(", ")}</p>
              <p>
                Expires {k.expires.toISOString().slice(0, 10)} · Last used{" "}
                {k.lastUsed?.toISOString() ?? "never"}
              </p>
              <Button type="submit" variant="outline">
                Revoke
              </Button>
            </form>
          ))}
          <KeyForm />
        </>
      )}
    </div>
  );
}
