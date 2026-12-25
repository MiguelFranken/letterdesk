"use client";

import { PenLine, Server } from "lucide-react";
import { useState } from "react";

import { saveDraftSettings } from "@/actions/settings/drafting";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import { useSettings } from "@/hooks/use-settings";
import { typingDelay } from "@/lib/settings/autosave";
import type { draftSettings } from "@letterdesk/database/schema";
import { Button } from "@letterdesk/ui/components/button";
import { MarkdownEditor } from "@letterdesk/ui/patterns/editor/markdown-editor";

import { TeamSelect, SettingsPanel } from "../shared";

type DraftConfig = typeof draftSettings.$inferSelect;
type ServerOption = { id: string; name: string; reads: number };
type Run = {
  settingsId: string;
  status: string;
  started: string;
  finished: string | null;
};

export function DraftingSettings({
  groups,
  initial,
  configs,
  servers,
  history,
}: {
  groups: Array<{ id: string; name: string }>;
  initial: string;
  configs: Array<DraftConfig>;
  servers: Array<ServerOption>;
  history: Array<Run>;
}) {
  const [team, setTeam] = useState(initial);
  const [log, setLog] = useState(false);
  const settings = configs.find((item) => item.teamId === team);
  const entries = history.filter((h) => h.settingsId === settings?.id);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex gap-1">
          {["Overview", "Run history"].map((text, index) => (
            <Button
              key={text}
              variant="ghost"
              aria-pressed={log === !!index}
              className="aria-pressed:bg-selected aria-pressed:text-foreground"
              onClick={() => setLog(!!index)}
            >
              {text}
            </Button>
          ))}
        </div>
        <TeamSelect groups={groups} team={team} onChange={setTeam} />
      </div>
      {settings && (
        <div className="mt-7">
          <h2 className="flex items-center gap-2 text-lg font-heading">
            <PenLine size={18} className="text-identity" />
            Draft a reply
          </h2>
          <p className="mt-1 mb-6 text-ui text-muted-foreground">
            Suggest a reply to the latest customer message. A teammate reviews
            and sends it.
          </p>
          {log ? (
            <SettingsPanel>
              {!entries.length && (
                <p className="p-5 text-muted-foreground">
                  No drafts processed yet. New customer messages will appear
                  here.
                </p>
              )}
              {entries.map((r, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-2 p-4"
                >
                  <div>
                    Message received{" "}
                    <p className="text-xs text-muted-foreground">
                      {new Date(r.started).toUTCString()}
                    </p>
                  </div>
                  <div className="text-right capitalize">
                    {r.status === "completed" ? "Draft added" : r.status}
                    {r.finished && (
                      <p className="text-xs text-muted-foreground">
                        {Math.ceil(
                          (Date.parse(r.finished) - Date.parse(r.started)) /
                            1000,
                        )}
                        s
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </SettingsPanel>
          ) : (
            <DraftForm
              key={settings.id}
              settings={settings}
              servers={servers}
            />
          )}
        </div>
      )}
    </>
  );
}

const instructionLimit = 8000;

const writes =
  pendingWrites<
    Pick<DraftConfig, "enabled" | "instructions" | "connectorIds">
  >();

function DraftForm({
  settings,
  servers,
}: {
  settings: DraftConfig;
  servers: Array<ServerOption>;
}) {
  const open = useSettings();
  const { value, update, reset } = useAutosave(
    writes,
    "draft:" + settings.id,
    {
      version: settings.version,
      value: {
        enabled: settings.enabled,
        instructions: settings.instructions,
        connectorIds: settings.connectorIds,
      },
    },
    async (next, saved) => {
      const version = await saveDraftSettings({
        ...next,
        version: saved.version ?? "",
        id: settings.id,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });

      if (!version) {
        throw Error("Draft settings changed");
      }

      return { value: next, version };
    },
    "Couldn’t save draft settings. Previous settings restored. Reload to check for changes.",
  );

  const { enabled, connectorIds } = value;

  function toggleConnector(id: string) {
    const next = connectorIds.includes(id)
      ? connectorIds.filter((item) => item !== id)
      : [...connectorIds, id];

    update({ ...value, connectorIds: next });
  }

  return (
    <div className="space-y-6 text-ui">
      <SettingsPanel>
        <button
          type="button"
          className="flex w-full items-center gap-2 p-4"
          role="switch"
          aria-label="Draft a reply"
          aria-checked={enabled}
          onClick={() => update({ ...value, enabled: !enabled })}
        >
          <span
            className={
              enabled
                ? "rounded-full bg-identity p-1"
                : "rounded-full bg-selected p-1"
            }
          >
            <span className="block w-6">
              <span
                className={
                  "block size-3 rounded-full bg-background motion-safe:transition-transform motion-safe:duration-150 " +
                  (enabled ? "translate-x-3" : "")
                }
              />
            </span>
          </span>
          {enabled ? "Enabled" : "Disabled"}
        </button>
        <div className="p-4">
          <MarkdownEditor
            key={reset}
            name="instructions"
            label="Additional instructions"
            defaultValue={value.instructions}
            maxLength={instructionLimit}
            placeholder="Use the team’s instructions and tone of voice…"
            onChange={(instructions) =>
              update({ ...value, instructions }, typingDelay)
            }
          />
        </div>
      </SettingsPanel>
      <fieldset>
        <legend className="font-medium">MCP connectors</legend>
        <p className="mt-1 mb-3 text-muted-foreground">
          Only allowed read-only tools can run automatically. Tools that require
          approval stay off.
        </p>
        <SettingsPanel>
          {!servers.length && (
            <button
              type="button"
              onClick={() => open({ section: "connectors" })}
              className="block p-4 text-identity"
            >
              Connect an MCP server
            </button>
          )}
          {servers.map((s) => (
            <label key={s.id} className="flex items-center gap-3 p-4">
              <Server size={16} />
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
              <span className="text-xs text-muted-foreground">
                {s.reads} eligible
              </span>
              <input
                name="connectorIds"
                type="checkbox"
                className="accent-identity"
                checked={connectorIds.includes(s.id)}
                onChange={() => toggleConnector(s.id)}
                value={s.id}
              />
            </label>
          ))}
        </SettingsPanel>
      </fieldset>
    </div>
  );
}
