import { ChevronLeft } from "lucide-react";
import { lazy } from "react";

import { PanelPlaceholder } from "@/components/workspace/placeholders";
import { SettingsScope } from "@/hooks/use-autosave";
import { useSettings } from "@/hooks/use-settings";
import type { Panel, SettingsClient } from "@/lib/api/settings";
import { catalog } from "@/lib/channels/catalog";
import { pages } from "@/lib/settings/pages";
import type { Destination } from "@/lib/settings/pages";
import { Badge } from "@letterdesk/ui/components/badge";

import { panels } from "./panels";

const AccountSettings = lazy(panels.account);
const SecurityHistory = lazy(panels.security);
const DataPrivacy = lazy(panels.privacy);
const ChannelSettings = lazy(panels.channels);
const TeamSettings = lazy(panels.teams);
const Developer = lazy(panels.developer);
const Drafting = lazy(panels.drafting);
const Memory = lazy(panels.memory);
const Profile = lazy(panels.agent);
const Connectors = lazy(panels.connectors);
const Decisions = lazy(panels.decisions);

type Props = {
  panel: Panel;
  target: Destination;
  client: SettingsClient;
};

function Body({ panel, target, client }: Props) {
  switch (panel.section) {
    case "security":
      return <SecurityHistory initial={panel.data} client={client} />;
    case "privacy":
      return <DataPrivacy {...panel.data} client={client} />;
    case "teams":
      return <TeamSettings {...panel.data} />;
    case "agent":
      return <Profile {...panel.data} />;
    case "memory":
      return <Memory {...panel.data} client={client} />;
    case "developer":
      return <Developer {...panel.data} />;
    case "decisions":
      return <Decisions {...panel.data} />;
    case "drafting":
      return <Drafting {...panel.data} />;
    case "connectors":
      return (
        <Connectors
          servers={panel.data}
          status={target.section === "connectors" ? target.status : undefined}
        />
      );
    case "channels":
      return <ChannelSettings data={panel.data} target={target} />;
    case "account":
      return <AccountSettings {...panel.data} />;
  }
}

export default function SettingsContent({
  data,
  client,
  target,
}: {
  data: Awaited<ReturnType<SettingsClient["section"]>> | undefined;
  client: SettingsClient;
  target: Destination;
}) {
  if (!data) {
    return <PanelPlaceholder />;
  }

  return (
    <SettingsScope value={data.scope}>
      <Section client={client} target={target} panel={data.panel} />
    </SettingsScope>
  );
}

function Section(props: Props) {
  const { panel, target } = props;
  const open = useSettings();
  const page = pages.find((item) => item.id === panel.section);
  const detail =
    target.section === "channels" &&
    panel.section === "channels" &&
    panel.data.owner
      ? catalog.find((item) => item.available && item.id === target.channel)
      : undefined;

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-reading px-5 py-6 md:px-12 md:py-12">
        {detail && (
          <button
            type="button"
            onClick={() => open({ section: "channels" })}
            className="mb-4 inline-flex items-center gap-1 text-ui text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft size={16} /> Channels
          </button>
        )}
        <div className="flex items-center gap-3">
          <h1 className="text-page">{detail?.name ?? page?.title}</h1>
          {detail?.available && panel.section === "channels" && (
            <Badge
              variant={panel.data.enabled[detail.id] ? "success" : "secondary"}
            >
              {panel.data.enabled[detail.id] ? "Active" : "Inactive"}
            </Badge>
          )}
        </div>
        <p className="mt-2 mb-6 text-ui text-muted-foreground">
          {detail?.description ?? page?.description}
        </p>
        <Body {...props} />
      </div>
    </div>
  );
}
