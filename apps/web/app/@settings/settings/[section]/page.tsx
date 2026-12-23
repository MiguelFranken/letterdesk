import { desc } from "drizzle-orm";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { redirect, notFound } from "next/navigation";

import { Developer } from "@/app/settings/access/developer";
import { DraftingSettings } from "@/app/settings/agent/drafting";
import { MemorySettings } from "@/app/settings/agent/memory";
import { AgentSettings } from "@/app/settings/agent/profile";
import { ChannelName } from "@/app/settings/connections/channel-name";
import { Channels } from "@/app/settings/connections/channels";
import { Connectors } from "@/app/settings/connections/connectors";
import {
  ResendSettings,
  PasswordSettings,
} from "@/app/settings/connections/forms";
import { InstagramSettings } from "@/app/settings/connections/instagram";
import { pages } from "@/app/settings/pages";
import { SettingsPanel, SettingsSection } from "@/app/settings/shared";
import { SettingsScope } from "@/app/settings/use-autosave";
import { DecisionSettings } from "@/app/settings/workspace/decisions";
import { TeamSettings } from "@/app/settings/workspace/team";
import { ThemeToggle } from "@/components/workspace/controls";
import { authUrl } from "@/lib/api/origin";
import { catalog } from "@/lib/channels/catalog";
import { instagram } from "@/lib/channels/instagram";
import { available } from "@/lib/channels/instagram-login";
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
  searchParams: Promise<{ mcp?: string; channel?: string; instagram?: string }>;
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

  const [
    channel,
    direct,
    people,
    groups,
    profiles,
    drafting,
    servers,
    decisions,
  ] = await Promise.all([
    section === "channels" && who.owner ? readChannel(who.tenant) : null,

    section === "channels" && who.owner
      ? instagram.readChannel(who.tenant)
      : null,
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
    section === "decisions" && who.owner ? scoped(who.tenant, policyFor) : null,
  ]);

  const selected = (await searchParams).channel;
  const detail =
    section === "channels" && who.owner
      ? catalog.find((item) => item.available && item.id === selected)
      : undefined;

  const connection = detail?.id === "instagram" ? direct : channel;

  return (
    <SettingsScope value={who.tenant + ":" + who.userId}>
      <div
        key={section}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto max-w-3xl px-5 py-6 md:px-12 md:py-12">
          {detail && (
            <Link
              href="/settings/channels"
              replace
              scroll={false}
              className="mb-4 inline-flex items-center gap-1 text-ui text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft size={16} /> Channels
            </Link>
          )}
          <h1 className="text-2xl font-heading tracking-tight">
            {detail?.name ?? page.title}
          </h1>
          <p className="mt-2 mb-6 text-ui text-muted-foreground">
            {detail?.description ?? page.description}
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
          {detail && connection?.enabled && (
            <ChannelName
              key={detail.id}
              kind={detail.id}
              name={connection.displayName}
              fallback={detail.name}
            />
          )}
          {detail?.id === "resend" && (
            <ResendSettings
              channel={channel?.summary ?? null}
              base={authUrl()}
              tenant={who.tenant}
            />
          )}
          {detail?.id === "instagram" && (
            <InstagramSettings
              channel={direct?.summary ?? null}
              ready={available()}
              status={(await searchParams).instagram}
              workspace={who.workspace}
            />
          )}
          {section === "channels" && !detail && (
            <Channels
              names={{
                resend: channel?.displayName,
                instagram: direct?.displayName,
              }}
              owner={who.owner}
              enabled={{
                resend: !!channel?.enabled,
                instagram: !!direct?.enabled,
              }}
            />
          )}
          {section === "account" && (
            <div className="space-y-10 text-ui">
              <SettingsPanel>
                <div className="space-y-1 p-4 wrap-anywhere">
                  <p className="font-medium">{who.email}</p>
                  <p className="text-muted-foreground">
                    {who.workspace} · {who.owner ? "Owner" : "Member"}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-medium">Appearance</p>
                    <p className="text-muted-foreground">
                      Choose a theme for this browser.
                    </p>
                  </div>
                  <ThemeToggle />
                </div>
              </SettingsPanel>
              <SettingsSection title="Security">
                <PasswordSettings />
              </SettingsSection>
            </div>
          )}
        </div>
      </div>
    </SettingsScope>
  );
}
