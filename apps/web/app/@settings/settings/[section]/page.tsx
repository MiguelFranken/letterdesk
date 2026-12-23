import { desc } from "drizzle-orm";
import { redirect, notFound } from "next/navigation";

import { Developer } from "@/app/settings/access/developer";
import { DraftingSettings } from "@/app/settings/agent/drafting";
import { MemorySettings } from "@/app/settings/agent/memory";
import { AgentSettings } from "@/app/settings/agent/profile";
import { Connectors } from "@/app/settings/connections/connectors";
import {
  ResendSettings,
  PasswordSettings,
} from "@/app/settings/connections/forms";
import { pages } from "@/app/settings/pages";
import { DecisionSettings } from "@/app/settings/workspace/decisions";
import { TeamSettings } from "@/app/settings/workspace/team";
import { ThemeToggle } from "@/components/workspace/controls";
import { authUrl } from "@/lib/api/origin";
import { catalog } from "@/lib/channels/catalog";
import { readChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { policyFor } from "@/lib/decisions/store";
import { list } from "@/lib/mcp/store";
import { identity } from "@/lib/workspace/session";
import { roster, teamGroups } from "@/lib/workspace/teams";
import {
  draftSettings,
  draftRuns,
  agentProfiles,
} from "@letterdesk/database/schema";

export default async function Settings({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ mcp?: string }>;
}) {
  const who = await identity();
  if (!who) {
    redirect("/");
  }

  const { section } = await params;
  if (section === "automations") {
    redirect("/settings/drafting");
  }

  const page = pages.find((p) => p.id === section);
  if (!page || ("private" in page && !who.owner)) {
    notFound();
  }

  const [channel, people, groups, profiles, drafting, servers, decisions] =
    await Promise.all([
      section === "channels" && who.owner ? readChannel(who.tenant) : null,

      section === "teams" ? roster(who.tenant, who.owner) : null,

      ["memory", "agent", "drafting"].includes(section)
        ? teamGroups(who.tenant)
        : null,
      section === "agent" && who.owner
        ? scoped(who.tenant, (tx) => tx.select().from(agentProfiles))
        : null,

      section === "drafting" && who.owner
        ? scoped(who.tenant, async (tx) => ({
            configs: await tx.select().from(draftSettings),
            history: (
              await tx
                .select()
                .from(draftRuns)
                .orderBy(desc(draftRuns.started))
                .limit(100)
            ).map((r) => ({
              settingsId: r.settingsId,
              status: r.status,
              started: r.started.toISOString(),
              finished: r.finished?.toISOString() ?? null,
            })),
          }))
        : null,
      section === "drafting" && who.owner ? list(who) : [],
      section === "decisions" && who.owner
        ? scoped(who.tenant, policyFor)
        : null,
    ]);

  return (
    <div
      key={section}
      className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <div className="mx-auto max-w-3xl px-5 py-6 md:px-12 md:py-12">
        <h1 className="text-2xl font-heading tracking-tight">{page.title}</h1>
        <p className="mt-2 mb-6 text-ui text-muted-foreground">
          {page.description}
        </p>
        {decisions && <DecisionSettings {...decisions} />}
        {section === "developer" && <Developer />}
        {section === "teams" && people && <TeamSettings {...people} />}
        {drafting && groups && (
          <DraftingSettings
            {...drafting}
            groups={groups}
            initial={who.team}
            servers={servers.map((s) => ({
              id: s.id,
              name: s.name,
              reads: s.tools.filter((t) => t.mode === "allow" && t.readOnly)
                .length,
            }))}
          />
        )}
        {section === "memory" && groups && (
          <MemorySettings groups={groups} initial={who.team} />
        )}
        {profiles && groups && (
          <AgentSettings
            profiles={profiles}
            groups={groups}
            initial={who.team}
          />
        )}
        {section === "connectors" && who.owner && (
          <Connectors
            servers={await list(who, true)}
            status={(await searchParams).mcp}
          />
        )}
        {section === "channels" && (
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
                        channel?.enabled
                          ? "text-xs text-identity"
                          : "text-xs text-muted-foreground"
                      }
                    >
                      {channel?.enabled ? "Active" : "Inactive"}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-ui text-muted-foreground">
                  {item.description}
                </p>
                {item.available &&
                  (who.owner ? (
                    <ResendSettings
                      channel={channel?.summary ?? null}
                      base={authUrl()}
                      tenant={who.tenant}
                    />
                  ) : (
                    <p className="mt-2 text-ui">
                      Only workspace owners can manage channels.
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
  );
}
