import { AgentSettings } from "./agent";
import { agentServers, agentProfiles } from "@/db/schema";
import { scoped } from "@/lib/db";
import Link from "next/link";
import { TeamSettings } from "./team";
import { roster } from "@/lib/teams";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { identity } from "@/lib/session";
import { readConnector } from "@/lib/connectors/resend";
import { catalog } from "@/lib/connectors/catalog";
import { ResendSettings, PasswordSettings } from "./forms";
import { ThemeToggle } from "@/components/workspace";

export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<{ mcp?: string }>;
}) {
  const who = await identity();
  if (!who) redirect("/");
  const connection = who.owner ? await readConnector(who.tenant) : null;
  const people = await roster(who.tenant, who.owner);
  const agent = who.owner
    ? await scoped(who.tenant, async (tx) => ({
        profiles: await tx.select().from(agentProfiles),
        servers: await tx
          .select({
            id: agentServers.id,
            name: agentServers.name,
            url: agentServers.url,
            teamId: agentServers.teamId,
            connected: agentServers.connected,
          })
          .from(agentServers),
      }))
    : null;
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 sm:px-8">
      <header className="flex h-16 items-center justify-between">
        <Link
          prefetch={false}
          href="/"
          className="flex items-center gap-2 text-ui text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={16} />
          Inbox
        </Link>
        <ThemeToggle />
      </header>
      <h1 className="text-2xl font-heading tracking-tight">Settings</h1>
      <p className="mt-1 text-ui text-muted-foreground wrap-anywhere">
        {who.workspace} · {who.email}
      </p>
      <TeamSettings {...people} />
      {agent && (
        <AgentSettings
          {...agent}
          groups={people.groups}
          initial={who.team}
          callback={process.env.BETTER_AUTH_URL + "/api/mcp/callback"}
          status={(await searchParams).mcp}
        />
      )}
      <h2 id="connectors" className="mt-8 mb-3 text-base font-heading">
        Connectors
      </h2>
      <div className="divide-y overflow-hidden rounded-xl border bg-panel">
        {catalog.map((item) => (
          <section key={item.id} className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-heading">{item.name}</h3>
              {!item.available ? (
                <span className="text-xs text-warning">
                  Not yet implemented
                </span>
              ) : who.owner ? (
                <span
                  className={
                    connection?.enabled
                      ? "text-xs text-identity"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {connection?.enabled ? "Active" : "Inactive"}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-ui text-muted-foreground">
              {item.description}
            </p>
            {item.available &&
              (who.owner ? (
                <ResendSettings
                  connection={connection?.summary ?? null}
                  base={process.env.BETTER_AUTH_URL!}
                  tenant={who.tenant}
                />
              ) : (
                <p className="mt-2 text-ui">
                  Only workspace owners can manage connections.
                </p>
              ))}
          </section>
        ))}
      </div>
      <h2 className="mt-8 mb-3 text-base font-heading">Account</h2>
      <PasswordSettings />
    </main>
  );
}
export const dynamic = "force-dynamic";
