"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Inbox, PenLine, Server, LoaderCircle } from "lucide-react";
import { Button } from "@letterdesk/ui/components/button";
import { MarkdownEditor } from "@letterdesk/ui/components/markdown-editor";
import type { automations } from "@/db/schema";
import { saveAutomation } from "./automation-actions";

type Rule = typeof automations.$inferSelect;
type ServerOption = { id: string; name: string; reads: number };
type Run = {
  rule: string;
  status: string;
  started: string;
  finished: string | null;
};
export function AutomationSettings({
  groups,
  initial,
  rules,
  servers,
  history,
  address,
}: {
  groups: { id: string; name: string }[];
  initial: string;
  rules: Rule[];
  servers: ServerOption[];
  history: Run[];
  address?: string;
}) {
  const [team, setTeam] = useState(initial);
  const [log, setLog] = useState(false);
  const [notice, setNotice] = useState("");
  const rule = rules.find(
    (r) => r.teamId === team && r.action === "draft-reply",
  );
  const entries = history.filter((h) => h.rule === rule?.id);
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
          aria-label="Automation team"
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
      {rule && (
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
                  No runs yet. New customer messages will appear here.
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
            <RuleForm
              key={rule.version}
              rule={rule}
              servers={servers}
              address={address}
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

function RuleForm({
  rule,
  servers,
  address,
  notice,
  notify,
}: {
  rule: Rule;
  servers: ServerOption[];
  address?: string;
  notice: string;
  notify: (message: string) => void;
}) {
  const [tooLong, setTooLong] = useState(false);
  const [enabled, toggle] = useState(rule.enabled);
  const [busy, start] = useTransition();
  return (
    <form
      className="space-y-6 text-ui"
      onChange={() => notify("")}
      onSubmit={(e) => {
        e.preventDefault();
        if (tooLong) return;
        const form = new FormData(e.currentTarget);
        start(async () => {
          try {
            const ok = await saveAutomation({
              id: rule.id,
              version: rule.version,
              enabled,
              zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              channel: form.get("channel") === "all" ? "all" : "resend",
              instructions: String(form.get("instructions")),
              connectorIds: form.getAll("connectorIds").map(String),
            });
            notify(
              ok
                ? "Automation saved."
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
      <label className="block font-medium">
        Trigger
        <span className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border bg-panel p-4 font-normal">
          <Inbox size={16} />
          Message received via
          <select
            name="channel"
            aria-label="Message channel"
            defaultValue={rule.channel}
            className="min-w-0 max-w-full truncate rounded-md border bg-elevated px-2 py-1"
          >
            <option value="all">All inbox channels</option>
            <option value="resend">
              Resend{address ? " · " + address : ""}
            </option>
          </select>
        </span>
      </label>
      <MarkdownEditor
        name="instructions"
        label="Additional instructions"
        defaultValue={rule.instructions}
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
                defaultChecked={rule.connectorIds.includes(s.id)}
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
          automation
        </Button>
      </div>
    </form>
  );
}
