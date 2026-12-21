import { desc } from "drizzle-orm";
import { automations, runs } from "@/db/schema";
import { AutomationSettings } from "../automations";
import { Integrations } from "../integrations";
import { list } from "@/lib/mcp/store";
import { AgentSettings } from "../agent";
import { agentProfiles } from "@/db/schema";
import { scoped } from "@/lib/db";
import Link from "next/link";
import { TeamSettings } from "../team";
import { roster } from "@/lib/teams";
import { redirect, notFound } from "next/navigation";
import { X } from "lucide-react";
import { identity } from "@/lib/session";
import { readConnector } from "@/lib/connectors/resend";
import { catalog } from "@/lib/connectors/catalog";
import { ResendSettings, PasswordSettings } from "../forms";
import { ThemeToggle } from "@/components/workspace";

import { SettingsNav } from "../navigation";
import { pages } from "../pages";
export const dynamic = "force-dynamic";
export default async function Settings({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ mcp?: string }>;
}) {
  const who = await identity();
  if (!who) redirect("/");
  const { section } = await params;
  const page = pages.find((p) => p.id === section);
  if (!page || ("private" in page && !who.owner)) notFound();
  const connection =
    (section === "connectors" || section === "automations") && who.owner
      ? await readConnector(who.tenant)
      : null;
  const people =
    section === "teams" || section === "agent" || section === "automations"
      ? await roster(who.tenant, who.owner)
      : null;
  const profiles =
    section === "agent" && who.owner
      ? await scoped(who.tenant, (tx) => tx.select().from(agentProfiles))
      : null;
  const automation =
    section === "automations" && who.owner
      ? await scoped(who.tenant, async (tx) => ({
          rules: await tx.select().from(automations),
          history: (
            await tx.select().from(runs).orderBy(desc(runs.started)).limit(100)
          ).map((r) => ({
            rule: r.rule,
            status: r.status,
            started: r.started.toISOString(),
            finished: r.finished?.toISOString() ?? null,
          })),
        }))
      : null;
  return (
    <main className="flex min-h-dvh max-md:flex-col">
      <SettingsNav owner={who.owner} active={section} />
      <div className="relative min-w-0 flex-1">
        <Link
          href="/"
          aria-label="Close settings"
          className="absolute right-4 top-4 rounded-md p-2 text-muted-foreground hover:bg-selected hover:text-foreground"
        >
          <X size={18} />
        </Link>
        <div className="mx-auto max-w-3xl px-5 pt-6 pb-16 md:px-10 md:pt-16">
          <h1 className="text-2xl font-heading tracking-tight">{page.title}</h1>
          <p className="mt-2 mb-9 text-ui text-muted-foreground">
            {page.description}
          </p>
          {section === "teams" && people && <TeamSettings {...people} />}
          {automation && people && (
            <AutomationSettings
              {...automation}
              groups={people.groups}
              initial={who.team}
              address={connection?.summary.address}
              servers={(await list(who)).map((s) => ({
                id: s.id,
                name: s.name,
                reads: s.tools.filter((t) => t.mode === "allow" && t.readOnly)
                  .length,
              }))}
            />
          )}
          {profiles && people && (
            <AgentSettings
              profiles={profiles}
              groups={people.groups}
              initial={who.team}
            />
          )}
          {section === "integrations" && who.owner && (
            <Integrations
              servers={await list(who, true)}
              status={(await searchParams).mcp}
            />
          )}
          {section === "connectors" && (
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
          )}
          {section === "account" && (
            <>
              <div className="flex items-center justify-between gap-3 border-y py-4">
                <div className="min-w-0 wrap-anywhere">
                  <p>{who.workspace}</p>
                  <p className="text-ui text-muted-foreground">{who.email}</p>
                </div>
                <ThemeToggle />
              </div>
              <h2 className="mt-8 mb-3 font-heading">Password</h2>
              <PasswordSettings />
            </>
          )}
        </div>
      </div>
    </main>
  );
}
