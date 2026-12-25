import { ChevronLeft } from "lucide-react";
import { lazy } from "react";

import { ThemeToggle } from "@/components/workspace/controls";
import { PanelPlaceholder } from "@/components/workspace/placeholders";
import { SettingsScope } from "@/hooks/use-autosave";
import { useSettings } from "@/hooks/use-settings";
import type { Panel, SettingsClient } from "@/lib/api/settings";
import { catalog } from "@/lib/channels/catalog";
import { pages } from "@/lib/settings/pages";
import type { Destination } from "@/lib/settings/pages";

import { ChannelName } from "./connections/channel-name";
import { Channels } from "./connections/channels";
import { PasswordSettings, ResendSettings } from "./connections/forms";
import { InstagramSettings } from "./connections/instagram";
import { SettingsPanel, SettingsSection } from "./shared";
import { TeamSettings } from "./workspace/team";

const Developer = lazy(() =>
  import("./access/developer").then((m) => ({ default: m.Developer })),
);

const Drafting = lazy(() =>
  import("./agent/drafting").then((m) => ({ default: m.DraftingSettings })),
);

const Memory = lazy(() =>
  import("./agent/memory").then((m) => ({ default: m.MemorySettings })),
);

const Profile = lazy(() =>
  import("./agent/profile").then((m) => ({ default: m.AgentSettings })),
);

const Connectors = lazy(() =>
  import("./connections/connectors").then((m) => ({ default: m.Connectors })),
);

const Decisions = lazy(() =>
  import("./workspace/decisions").then((m) => ({
    default: m.DecisionSettings,
  })),
);

type Props = {
  panel: Panel;
  target: Destination;
  client: SettingsClient;
};

function Body({ panel, target, client }: Props) {
  switch (panel.section) {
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
    case "channels": {
      const data = panel.data;
      if (!data.owner || target.section !== "channels" || !target.channel) {
        return (
          <Channels
            owner={data.owner}
            names={data.names}
            enabled={data.enabled}
          />
        );
      }

      const kind = target.channel;

      return (
        <>
          {data.enabled[kind] && (
            <ChannelName
              kind={kind}
              name={data.names[kind] ?? null}
              fallback={kind === "instagram" ? "Instagram" : "Resend"}
            />
          )}
          {kind === "instagram" ? (
            <InstagramSettings
              channel={data.instagram}
              ready={data.ready}
              status={target.status}
              workspace={data.workspace}
            />
          ) : (
            <ResendSettings
              channel={data.resend}
              base={data.base}
              tenant={data.tenant}
            />
          )}
        </>
      );
    }
    case "account":
      return (
        <div className="space-y-10 text-ui">
          <SettingsPanel>
            <div className="space-y-1 p-4 wrap-anywhere">
              <p className="font-medium">{panel.data.email}</p>
              <p className="text-muted-foreground">
                {panel.data.workspace} · {panel.data.owner ? "Owner" : "Member"}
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
      );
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
      <div className="mx-auto max-w-3xl px-5 py-6 md:px-12 md:py-12">
        {detail && (
          <button
            type="button"
            onClick={() => open({ section: "channels" })}
            className="mb-4 inline-flex items-center gap-1 text-ui text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft size={16} /> Channels
          </button>
        )}
        <h1 className="text-2xl font-heading tracking-tight">
          {detail?.name ?? page?.title}
        </h1>
        <p className="mt-2 mb-6 text-ui text-muted-foreground">
          {detail?.description ?? page?.description}
        </p>
        <Body {...props} />
      </div>
    </div>
  );
}
