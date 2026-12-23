"use client";

import { useEffect, useState } from "react";

import { Button } from "@letterdesk/ui/components/button";
import { MarkdownEditor } from "@letterdesk/ui/patterns/editor/markdown-editor";

import { typingDelay } from "../autosave";
import { SettingsPanel, SettingsSection, TeamSelect } from "../shared";
import type { TeamOptions } from "../shared";
import { pendingWrites, useAutosave } from "../use-autosave";
import { teamMemory } from "./memory-actions";

type Memory = NonNullable<Awaited<ReturnType<typeof teamMemory>>>;

export function MemorySettings({ groups, initial }: TeamOptions) {
  const [team, setTeam] = useState(initial);
  const [reload, setReload] = useState(0);

  return (
    <SettingsSection
      title="Team"
      action={<TeamSelect groups={groups} team={team} onChange={setTeam} />}
    >
      <SettingsPanel>
        <MemoryLoader key={team + reload} team={team} />
      </SettingsPanel>
      <Button variant="outline" onClick={() => setReload((count) => count + 1)}>
        Reload
      </Button>
    </SettingsSection>
  );
}

function MemoryLoader({ team }: { team: string }) {
  const [memory, setMemory] = useState<Memory>();
  const [notice, setNotice] = useState("Loading memory…");

  useEffect(() => {
    let active = true;
    teamMemory(team)
      .then((data) => {
        if (active && data) {
          setMemory(data);
        } else if (active) {
          setNotice(
            "Private Blob storage is not configured for this environment.",
          );
        }
      })
      .catch(() => {
        if (active) {
          setNotice("Could not load memory. Try reloading.");
        }
      });

    return () => {
      active = false;
    };
  }, [team]);

  if (!memory) {
    return (
      <p role="status" className="p-5 text-muted-foreground">
        {notice}
      </p>
    );
  }

  return <MemoryEditor team={team} memory={memory} />;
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
      <p className="text-xs text-muted-foreground">
        Used in reply drafts. Leave out personal data and secrets. Clearing the
        editor removes all entries.
      </p>
    </div>
  );
}
