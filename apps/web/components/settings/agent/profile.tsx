"use client";

import { useState } from "react";

import { updateAgent } from "@/actions/settings/profile";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import { typingDelay } from "@/lib/settings/autosave";
import { MarkdownEditor } from "@letterdesk/ui/patterns/editor/markdown-editor";

import { SettingsPanel, SettingsSection, TeamSelect } from "../shared";
import type { TeamOptions } from "../shared";

type Profile = { teamId: string; voice: string; facts: string };

export function AgentSettings({
  groups,
  initial,
  profiles,
}: TeamOptions & { profiles: Array<Profile> }) {
  const [team, setTeam] = useState(initial);
  const profile = profiles.find((item) => item.teamId === team);

  return (
    <SettingsSection
      title="Team"
      action={<TeamSelect groups={groups} team={team} onChange={setTeam} />}
    >
      <SettingsPanel>
        <Instructions key={team} team={team} profile={profile} />
      </SettingsPanel>
    </SettingsSection>
  );
}

const writes = pendingWrites<Pick<Profile, "voice" | "facts">>();

function Instructions({ team, profile }: { team: string; profile?: Profile }) {
  const { value, update, reset } = useAutosave(
    writes,
    "profile:" + team,
    {
      value: { voice: profile?.voice ?? "", facts: profile?.facts ?? "" },
      version: null,
    },
    async (next) => {
      await updateAgent({ kind: "profile", team, ...next });

      return { value: next, version: null };
    },
    "Couldn’t save instructions. Previous instructions restored.",
  );

  return (
    <div key={reset} className="space-y-5 p-5">
      <MarkdownEditor
        name="facts"
        label="General instructions and facts"
        onChange={(facts) => update({ ...value, facts }, typingDelay)}
        maxLength={20_000}
        defaultValue={value.facts}
        placeholder="Policies, opening hours and details the agent should know…"
      />
      <MarkdownEditor
        name="voice"
        label="Tone and voice"
        onChange={(voice) => update({ ...value, voice }, typingDelay)}
        maxLength={20_000}
        defaultValue={value.voice}
        placeholder="Describe your style or paste examples of customer messages and replies…"
      />
      <p className="text-meta text-muted-foreground">
        Included with every team draft. Leave out secrets and personal data.
      </p>
    </div>
  );
}
