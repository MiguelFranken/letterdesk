"use client";

import { useState, useTransition } from "react";

import { textField } from "@/lib/form";
import { Button } from "@letterdesk/ui/components/button";
import { MarkdownEditor } from "@letterdesk/ui/patterns/editor/markdown-editor";

import { updateAgent } from "./profile-actions";

export function AgentSettings({
  groups,
  initial,
  profiles,
}: {
  groups: Array<{ id: string; name: string }>;
  initial: string;
  profiles: Array<{ teamId: string; voice: string; facts: string }>;
}) {
  const [team, setTeam] = useState(initial);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const profile = profiles.find((p) => p.teamId === team);

  function save(data: Parameters<typeof updateAgent>[0]) {
    setNotice("");
    start(async () => {
      try {
        await updateAgent(data);
        setNotice("Instructions saved.");
      } catch {
        setNotice("Could not save changes. Try again.");
      }
    });
  }

  const [lengths, setLengths] = useState({ voice: 0, facts: 0 });

  function changed(key: "facts" | "voice", value: string) {
    setNotice("");
    setLengths((old) => ({ ...old, [key]: value.length }));
  }

  return (
    <section id="agent" className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-heading">Team</h2>
        <select
          aria-label="Agent team"
          className="max-w-56 truncate rounded-md border bg-panel px-2 py-1 text-ui"
          value={team}
          disabled={pending}
          onChange={(e) => {
            setTeam(e.target.value);
            setLengths({ voice: 0, facts: 0 });
            setNotice("");
          }}
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      <div className="divide-y rounded-xl border bg-panel">
        <form
          key={team}
          className="space-y-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            save({
              kind: "profile",
              team,
              voice: textField(form, "voice"),
              facts: textField(form, "facts"),
            });
          }}
        >
          <MarkdownEditor
            name="facts"
            label="General instructions and facts"
            onChange={(value) => changed("facts", value)}
            maxLength={20_000}
            defaultValue={profile?.facts}
            placeholder="Policies, opening hours and details the agent should know…"
          />

          <MarkdownEditor
            name="voice"
            label="Tone and voice"
            onChange={(value) => changed("voice", value)}
            maxLength={20_000}
            defaultValue={profile?.voice}
            placeholder="Describe your style or paste examples of customer messages and replies…"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Included with every team draft. Leave out secrets and personal
              data.
            </p>
            <Button
              type="submit"
              disabled={
                pending || lengths.voice > 20_000 || lengths.facts > 20_000
              }
            >
              Save instructions
            </Button>
          </div>
        </form>
      </div>
      <p role="status" className="text-ui text-muted-foreground">
        {notice}
      </p>
    </section>
  );
}
