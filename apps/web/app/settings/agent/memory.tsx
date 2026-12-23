"use client";

import { useEffect, useState, useTransition } from "react";

import { Button } from "@letterdesk/ui/components/button";
import { Textarea } from "@letterdesk/ui/components/textarea";

import { teamMemory } from "./memory-actions";

export function MemorySettings({
  groups,
  initial,
}: {
  groups: Array<{ id: string; name: string }>;
  initial: string;
}) {
  const [team, setTeam] = useState(initial);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<{ text: string; revision: string }>();
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("Loading memory…");
  const [reload, setReload] = useState(0);
  const dirty = !!saved && text !== saved.text;
  useEffect(() => {
    let active = true;
    teamMemory(team)
      .then((data) => {
        if (!active) {
          return;
        }

        if (!data) {
          setNotice(
            "Private Blob storage is not configured for this environment.",
          );

          return;
        }

        setSaved(data);
        setText(data.text);
        setNotice("");
      })
      .catch(() => {
        if (active) {
          setNotice("Could not load memory. Try reloading.");
        }
      });

    return () => {
      active = false;
    };
  }, [team, reload]);

  function discard() {
    return !dirty || window.confirm("Discard unsaved memory changes?");
  }

  return (
    <section className="space-y-4 rounded-xl border bg-panel p-5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="memory-team" className="font-heading">
          Team
        </label>
        <select
          id="memory-team"
          className="max-w-56 truncate rounded-md border bg-panel px-2 py-1 text-ui"
          value={team}
          disabled={pending}
          onChange={(e) => {
            if (discard() && team !== e.target.value) {
              setSaved(undefined);
              setNotice("Loading memory…");
              setTeam(e.target.value);
            }
          }}
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      {saved && (
        <>
          <label htmlFor="memory-text" className="text-ui font-medium">
            Shared memory
          </label>
          <Textarea
            id="memory-text"
            className="mt-2 min-h-64"
            placeholder="Add a preference or fact on each line…"
            value={text}
            disabled={pending}
            maxLength={12_000}
            onChange={(e) => {
              setText(e.target.value);
              setNotice("");
            }}
          />
          <p className="text-xs text-muted-foreground">
            {text.length.toLocaleString("en")} / 12,000 characters · Used in
            reply drafts. Leave out personal data and secrets. Clear the text
            and save to delete all entries.
          </p>
        </>
      )}
      <div className="flex items-center justify-end gap-2">
        <p role="status" className="mr-auto text-ui text-muted-foreground">
          {notice}
        </p>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            if (discard()) {
              setSaved(undefined);
              setNotice("Loading memory…");
              setReload((n) => n + 1);
            }
          }}
        >
          Reload
        </Button>
        <Button
          disabled={!dirty || pending}
          onClick={() =>
            start(async () => {
              if (!saved) {
                return;
              }

              try {
                const next = await teamMemory(team, {
                  text,
                  revision: saved.revision,
                });

                if (!next) {
                  throw Error();
                }

                setSaved(next);
                setNotice("Memory saved.");
              } catch {
                setNotice(
                  "Could not save. Copy your edits and reload to check for newer entries.",
                );
              }
            })
          }
        >
          Save memory
        </Button>
      </div>
    </section>
  );
}
