import type { Panel } from "@/lib/api/settings";
import type { Destination } from "@/lib/settings/pages";

import { ChannelName } from "./channel-name";
import { Channels } from "./channels";
import { ResendSettings } from "./forms";
import { InstagramSettings } from "./instagram";

type Props = {
  data: Extract<Panel, { section: "channels" }>["data"];
  target: Destination;
};

export default function ChannelSettings({ data, target }: Props) {
  if (!data.owner || target.section !== "channels" || !target.channel) {
    return (
      <Channels owner={data.owner} names={data.names} enabled={data.enabled} />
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
          signature={data.signature}
          base={data.base}
          tenant={data.tenant}
        />
      )}
    </>
  );
}
