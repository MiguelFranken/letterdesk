"use client";
import { useState, useRef, useTransition } from "react";
import { Plus, Server, Trash2 } from "lucide-react";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { Textarea } from "@letterdesk/ui/components/textarea";
import { updateAgent } from "./agent-actions";

export function AgentSettings({
  groups,
  initial,
  profiles,
  servers,
  callback,
  status,
}: {
  groups: { id: string; name: string }[];
  initial: string;
  profiles: { teamId: string; voice: string; facts: string }[];
  servers: {
    teamId: string;
    id: string;
    name: string;
    url: string;
    connected: boolean;
  }[];
  callback: string;
  status?: string;
}) {
  const [team, setTeam] = useState(initial);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState(
    status === "connected"
      ? "Server connected."
      : status === "failed"
        ? "Authorization failed. Remove the pending server and try again."
        : "",
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const profile = profiles.find((p) => p.teamId === team);
  const list = servers.filter((s) => s.teamId === team);
  function save(data: Parameters<typeof updateAgent>[0]) {
    setNotice("");
    start(async () => {
      try {
        const location = await updateAgent(data);
        if (location) {
          window.location.assign(location);
          return;
        }
        setNotice(
          data.kind === "remove" ? "Server removed." : "Instructions saved.",
        );
      } catch {
        setNotice(
          data.kind === "connect"
            ? "Could not start OAuth. Check the URL, client registration and server name."
            : "Could not save changes. Try again.",
        );
      }
    });
  }
  const field =
    "mt-2 block min-h-28 rounded-lg border border-input bg-background p-3 font-normal focus-visible:outline-ring";
  return (
    <section id="agent" className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-heading">Reply agent</h2>
        <select
          aria-label="Agent team"
          className="max-w-56 truncate rounded-md border bg-panel px-2 py-1 text-ui"
          value={team}
          disabled={pending}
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
              voice: String(form.get("voice")),
              facts: String(form.get("facts")),
            });
          }}
        >
          <label className="block font-medium">
            General instructions and facts
            <Textarea
              name="facts"
              className={field}
              maxLength={20000}
              defaultValue={profile?.facts}
              placeholder="Policies, opening hours and details the agent should know…"
            />
          </label>
          <label className="block font-medium">
            Tone and voice
            <Textarea
              name="voice"
              className={field}
              maxLength={20000}
              defaultValue={profile?.voice}
              placeholder="Describe your style or paste examples of customer messages and replies…"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Included with every team draft. Leave out secrets and personal
              data.
            </p>
            <Button type="submit" disabled={pending}>
              Save instructions
            </Button>
          </div>
        </form>
        <div className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-heading">MCP servers</h3>
            <Button
              variant="outline"
              onClick={() => {
                setNotice("");
                dialog.current?.showModal();
              }}
            >
              <Plus />
              Add server
            </Button>
          </div>
          {!list.length && (
            <p className="rounded-lg border border-dashed p-4 text-ui text-muted-foreground">
              No MCP servers connected. The agent uses your thread and team
              instructions.
            </p>
          )}
          {list.map((s) => (
            <div
              key={s.id}
              className="flex items-center gap-3 rounded-lg border p-3"
            >
              <Server size={16} />
              <div className="min-w-0 flex-1">
                <p className="truncate">{s.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {new URL(s.url).hostname}
                </p>
              </div>
              <span className="text-xs text-muted-foreground">
                {s.connected ? "Connected" : "Pending"}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Remove " + s.name}
                disabled={pending}
                onClick={() => {
                  if (confirm("Disconnect this server for the whole team?"))
                    save({ kind: "remove", team, id: s.id });
                }}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
      </div>
      <p role="status" className="mt-2 text-ui">
        {notice}
      </p>
      <dialog
        aria-labelledby="add-server"
        ref={dialog}
        className="fixed inset-0 m-auto w-full max-w-md rounded-xl border bg-panel p-6 text-foreground backdrop:bg-black/60"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save({
              kind: "connect",
              team,
              name: String(f.get("name")),
              url: String(f.get("url")),
              clientId: String(f.get("clientId")),
            });
          }}
        >
          <h3 id="add-server" className="text-lg font-heading">
            Add an MCP server
          </h3>
          <p className="text-ui text-muted-foreground">
            Connect only trusted servers. Your team can use your OAuth access
            for tools the server labels read-only. Lookup arguments go to that
            server.
          </p>
          <label className="block">
            Name
            <Input
              className="mt-2"
              name="name"
              required
              maxLength={64}
              placeholder="Workshop catalog"
            />
          </label>
          <label className="block">
            Server URL
            <Input
              className="mt-2"
              name="url"
              required
              type="url"
              placeholder="https://example.com/mcp"
            />
          </label>
          <label className="block">
            Public client ID (optional)
            <Input
              name="clientId"
              className="mt-2"
              placeholder="Register automatically"
            />
          </label>
          <p className="text-xs text-muted-foreground">
            OAuth redirect URL{" "}
            <code className="block select-all wrap-anywhere">{callback}</code>
          </p>
          <p role="status" className="text-ui text-warning">
            {notice}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Connecting…" : "Continue with OAuth"}
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
