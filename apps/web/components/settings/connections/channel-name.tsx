"use client";

import { renameChannel } from "@/actions/settings/channels";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import { useRefreshSettings } from "@/hooks/use-settings";
import { typingDelay } from "@/lib/settings/autosave";
import { Input } from "@letterdesk/ui/components/input";

const writes = pendingWrites<string>();

export function ChannelName({
  kind,
  name,
  fallback,
}: {
  kind: string;
  name: string | null;
  fallback: string;
}) {
  const refresh = useRefreshSettings();
  const { value, update } = useAutosave(
    writes,
    "channel-name:" + kind,
    { value: name ?? "", version: name },
    async (next, previous) => {
      const saved = await renameChannel(kind, previous.version, next);
      refresh("channels");

      return { value: saved ?? "", version: saved };
    },
    "Couldn’t rename the channel. Refresh and try again.",
  );

  return (
    <label className="grid min-w-0 gap-1.5">
      Channel name
      <Input
        placeholder={fallback}
        maxLength={64}
        value={value}
        onChange={(event) => update(event.target.value, typingDelay)}
      />
    </label>
  );
}
