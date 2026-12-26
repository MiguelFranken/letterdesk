"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { teamMemory } from "@/actions/settings/memory";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import type { SettingsClient } from "@/lib/api/settings";
import { typingDelay } from "@/lib/settings/autosave";
import { Button } from "@letterdesk/ui/components/button";
import { MarkdownEditor } from "@letterdesk/ui/patterns/editor/markdown-editor";

import { SettingsPanel, SettingsSection, TeamSelect } from "../shared";
import type { TeamOptions } from "../shared";

type Memory = NonNullable<Awaited<ReturnType<typeof teamMemory>>>;

export function MemorySettings({
  groups,
  initial,
  client,
}: TeamOptions & { client: SettingsClient }) {
  const [team, setTeam] = useState(initial);
  const memory = useQuery({
    queryKey: ["settings", "memory", team],
    queryFn: ({ signal }) => client.memory(team, { signal }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  return (
    <SettingsSection
      title="Team"
      action={<TeamSelect groups={groups} team={team} onChange={setTeam} />}
    >
      <SettingsPanel>
        {memory.data ? (
          <MemoryEditor key={team} team={team} memory={memory.data} />
        ) : (
          <p role="status" className="p-5 text-muted-foreground">
            {memory.isPending && "Loading memory…"}
            {memory.isError && "Could not load memory. Try reloading."}
            {memory.isSuccess &&
              "Private Blob storage is not configured for this environment."}
          </p>
        )}
      </SettingsPanel>
      <Button
        variant="outline"
        disabled={memory.isFetching}
        onClick={() => void memory.refetch()}
      >
        Reload
      </Button>
    </SettingsSection>
  );
}

const writes = pendingWrites<string>();

function MemoryEditor({ team, memory }: { team: string; memory: Memory }) {
  const { value, update, reset } = useAutosave(
    writes,
    "memory:" + team,
    { value: memory.text, version: memory.revision },
    async (text, saved) => {
      const result = await teamMemory(team, {
        text,
        revision: saved.version ?? "",
      });

      if (!result) {
        throw Error("Memory unavailable");
      }

      return { value: result.text, version: result.revision };
    },
    "Couldn’t save memory. Previous text restored. Reload to check for newer entries.",
  );

  return (
    <div className="space-y-4 p-5">
      <MarkdownEditor
        key={reset}
        name="memory"
        label="Shared memory"
        maxLength={12_000}
        defaultValue={value}
        placeholder="Add a writing preference or a fact…"
        onChange={(text) => update(text, typingDelay)}
      />
      <p className="text-meta text-muted-foreground">
        Used in reply drafts. Leave out personal data and secrets. Clearing the
        editor removes all entries.
      </p>
    </div>
  );
}
