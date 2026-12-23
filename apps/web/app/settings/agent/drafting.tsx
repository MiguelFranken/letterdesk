"use client";

import { PenLine, Server, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { textField } from "@/lib/form";
import type { draftSettings } from "@letterdesk/database/schema";
import { Button } from "@letterdesk/ui/components/button";
import { MarkdownEditor } from "@letterdesk/ui/patterns/editor/markdown-editor";

import { saveDraftSettings } from "./draft-actions";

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
  const [notice, setNotice] = useState("");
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
        <select
          aria-label="Drafting team"
          className="max-w-52 rounded-md border bg-panel px-2 py-1 text-ui"
          value={team}
          onChange={(e) => {
            setTeam(e.target.value);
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
            <div className="divide-y rounded-xl border bg-panel text-ui">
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
            </div>
          ) : (
            <DraftForm
              key={settings.version}
              settings={settings}
              servers={servers}
              notice={notice}
              notify={setNotice}
            />
          )}
        </div>
      )}
    </>
  );
}

const instructionLimit = 8000;

function DraftForm({
  settings,
  servers,
  notice,
  notify,
}: {
  settings: DraftConfig;
  servers: Array<ServerOption>;
  notice: string;
  notify: (message: string) => void;
}) {
  const [tooLong, setTooLong] = useState(false);
  const [enabled, toggle] = useState(settings.enabled);
  const [busy, start] = useTransition();

  return (
    <form
      className="space-y-6 text-ui"
      onChange={() => notify("")}
      onSubmit={(e) => {
        e.preventDefault();
        if (tooLong) {
          return;
        }

        const form = new FormData(e.currentTarget);
        start(async () => {
          try {
            const ok = await saveDraftSettings({
              id: settings.id,
              version: settings.version,
              enabled,
              zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              instructions: textField(form, "instructions"),
              connectorIds: form.getAll("connectorIds").map(String),
            });

            notify(
              ok
                ? "Draft settings saved."
                : "Settings changed. Reload to review the latest version.",
            );
          } catch {
            notify("Could not save. Check your connections and try again.");
          }
        });
      }}
    >
      <button
        type="button"
        className="flex items-center gap-2"
        role="switch"
        aria-label="Draft a reply"
        aria-checked={enabled}
        onClick={() => {
          toggle(!enabled);
          notify("");
        }}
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
      <MarkdownEditor
        name="instructions"
        label="Additional instructions"
        defaultValue={settings.instructions}
        maxLength={instructionLimit}
        placeholder="Use the team’s instructions and tone of voice…"
        onChange={(value) => {
          setTooLong(value.length > instructionLimit);
          notify("");
        }}
      />
      <fieldset>
        <legend className="font-medium">MCP connectors</legend>
        <p className="mt-1 mb-3 text-muted-foreground">
          Only allowed read-only tools can run automatically. Tools that require
          approval stay off.
        </p>
        <div className="divide-y rounded-xl border bg-panel">
          {!servers.length && (
            <Link
              replace
              scroll={false}
              href="/settings/connectors"
              className="block p-4 text-identity"
            >
              Connect an MCP server
            </Link>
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
                defaultChecked={settings.connectorIds.includes(s.id)}
                value={s.id}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center justify-between gap-3">
        <span role="status" className="text-muted-foreground">
          {notice}
        </span>
        <Button disabled={busy || tooLong} type="submit">
          {busy && <LoaderCircle className="motion-safe:animate-spin" />}Save
          draft settings
        </Button>
      </div>
    </form>
  );
}
