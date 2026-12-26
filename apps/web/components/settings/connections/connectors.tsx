"use client";

import { Plus, Trash2, ChevronRight, Server, LoaderCircle } from "lucide-react";
import { useState, useRef, useTransition } from "react";

import { connectorAction } from "@/actions/settings/connectors";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import { useRefreshSettings } from "@/hooks/use-settings";
import { textField } from "@/lib/form";
import type { list } from "@/lib/mcp/store";
import { typingDelay } from "@/lib/settings/autosave";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { Select } from "@letterdesk/ui/components/select";

import { SettingsPanel } from "../shared";

type Action = Parameters<typeof connectorAction>[0];
type Rows = Awaited<ReturnType<typeof list>>;
const labels = {
  pending: "Awaiting consent",
  connected: "Connected",
  disabled: "Disabled",
  failed: "Authorization failed",
  "reauthorization-required": "Reconnect required",
};

export function Connectors({
  servers,
  status,
}: {
  servers: Rows;
  status?: string;
}) {
  const refresh = useRefreshSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();

  const [notice, setNotice] = useState(
    status === "connected"
      ? "Connected. Review permissions before using tools."
      : status === "failed"
        ? "Authorization failed or expired. Try connecting again."
        : "",
  );

  const [error, setError] = useState("");

  function run(action: Action) {
    setError("");
    setNotice("");
    start(async () => {
      try {
        const result = await connectorAction(action);
        refresh("connectors");
        if ("location" in result) {
          if (result.location) {
            if (
              result.location.code &&
              !window.confirm(
                "Check that the authorization page shows " +
                  result.location.code +
                  ".",
              )
            ) {
              return;
            }

            window.location.assign(result.location.url);

            return;
          }

          setNotice(
            "Couldn’t connect to this server. Check the URL and ask the provider to allow new connections, then try again.",
          );
        } else if (typeof result.message === "string") {
          setNotice(result.message);
        }

        dialog.current?.close();
      } catch {
        const message =
          "Could not update this connector. Check your permissions and the public HTTPS address.";

        if (dialog.current?.open) {
          setError(message);
        } else {
          setNotice(message);
        }
      }
    });
  }

  return (
    <section id="connectors" className="scroll-mt-6 text-ui">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-section">MCP servers</h2>
        <Button
          disabled={pending}
          variant="outline"
          onClick={() => {
            setError("");
            dialog.current?.showModal();
          }}
        >
          <Plus />
          Add server
        </Button>
      </div>
      <SettingsPanel>
        {!servers.length && (
          <div className="p-5">
            <h3 className="font-medium">No MCP servers</h3>
            <p className="mt-1 text-ui text-muted-foreground">
              Connect a trusted service so everyone in this workspace can use
              its tools in Agent.
            </p>
          </div>
        )}
        {servers.map((s) => (
          <Connector key={s.id} server={s} pending={pending} run={run} />
        ))}
      </SettingsPanel>
      <p
        role="status"
        className="mt-2 flex items-center gap-2 text-ui text-muted-foreground"
      >
        {pending ? (
          <>
            <LoaderCircle className="size-4 motion-safe:animate-spin" />
            Updating connector…
          </>
        ) : (
          notice
        )}
      </p>
      <dialog
        ref={dialog}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
          }
        }}
        aria-labelledby="add-server"
        className="m-auto w-full max-w-md rounded-xl border bg-panel p-5 text-foreground shadow-dialog backdrop:bg-overlay"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            run({
              kind: "add",
              name: textField(data, "name"),
              url: textField(data, "url"),
            });
          }}
        >
          <h3 id="add-server" className="text-section">
            Add an MCP server
          </h3>
          <p className="text-ui text-muted-foreground">
            Everyone in this workspace will use the account you authorize. All
            tools start enabled without confirmation in chat, including tools
            that can change or delete data. Choose the narrowest access
            available during authorization.
          </p>
          <label className="block">
            Name
            <Input
              className="mt-2"
              name="name"
              required
              maxLength={64}
              placeholder="Workshop bookings"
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
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              type="button"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </Button>
            <Button disabled={pending} type="submit">
              {pending ? "Connecting…" : "Connect"}
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

const writes = pendingWrites<Pick<Rows[number], "name" | "tools">>();

function Connector({
  server: s,
  pending,
  run,
}: {
  server: Rows[number];
  pending: boolean;
  run: (action: Action) => void;
}) {
  const { value, update } = useAutosave(
    writes,
    "connector:" + s.id,
    { value: { name: s.name, tools: s.tools }, version: s.version },
    async (next, saved) => {
      const result = await connectorAction({
        kind: "configure",
        id: s.id,
        version: saved.version ?? "",
        name: next.name,
        modes: next.tools.map(({ name, mode }) => ({ name, mode })),
      });

      if (!result.message || typeof result.message === "string") {
        throw Error("Connector unavailable");
      }

      return {
        value: { ...next, name: next.name.trim() },
        version: result.message.version,
      };
    },
    "Couldn’t update the connector. Previous permissions and name restored.",
  );

  function setModes(modes: Array<Mode>) {
    const tools = value.tools.map((tool, index) => ({
      ...tool,
      mode: modes[index],
    }));

    update({ ...value, tools });
  }

  return (
    <details className="group">
      <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-muted">
        <Server className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{value.name}</span>
          <span className="block truncate text-meta text-muted-foreground">
            {s.url}
          </span>
        </span>
        <span
          className={
            s.status === "connected"
              ? "text-meta text-identity"
              : "text-meta text-muted-foreground"
          }
        >
          {labels[s.status]}
        </span>
        <ChevronRight className="size-4 group-open:rotate-90" />
      </summary>
      <div className="space-y-4 border-t p-4">
        <div className="flex flex-wrap gap-2">
          {s.status !== "failed" && s.status !== "pending" && (
            <Button
              disabled={pending}
              variant="outline"
              onClick={() => run({ kind: "test", id: s.id })}
            >
              {s.status === "disabled" ? "Test and enable" : "Test connection"}
            </Button>
          )}
          <Button
            disabled={pending}
            variant="outline"
            onClick={() => run({ kind: "authorize", id: s.id })}
          >
            Reconnect
          </Button>
          {s.status === "connected" && (
            <Button
              disabled={pending}
              variant="ghost"
              onClick={() => run({ kind: "disable", id: s.id })}
            >
              Disable
            </Button>
          )}
          <Button
            disabled={pending}
            variant="destructive"
            onClick={() => {
              if (
                window.confirm(
                  "Remove " + s.name + " for everyone in this workspace?",
                )
              ) {
                run({ kind: "remove", id: s.id });
              }
            }}
          >
            <Trash2 />
            Remove
          </Button>
        </div>
        <p className="text-meta text-muted-foreground">
          {s.tools.length} tools
        </p>
        {s.status === "connected" && (
          <div className="space-y-3">
            <label className="block text-ui">
              Connection name
              <Input
                required
                className="mt-1"
                name="name"
                maxLength={64}
                value={value.name}
                onChange={(event) =>
                  update({ ...value, name: event.target.value }, typingDelay)
                }
              />
            </label>
            <ToolPermissions tools={value.tools} setModes={setModes} />
          </div>
        )}
      </div>
    </details>
  );
}

type Mode = Rows[number]["tools"][number]["mode"];

const permissions = [
  { value: "chat", label: "Allow in chat" },
  { value: "allow", label: "Always allow" },
  { value: "ask", label: "Ask every time" },
  { value: "off", label: "Off" },
] as const;

const writePermissions = permissions.filter((item) => item.value !== "allow");

function ToolPermissions({
  tools,
  setModes,
}: {
  tools: Rows[number]["tools"];
  setModes: (modes: Array<Mode>) => void;
}) {
  const [query, setQuery] = useState("");
  const modes = tools.map((tool) => tool.mode);

  function setMode(index: number, mode: Mode) {
    const next = [...modes];
    next[index] = mode;
    setModes(next);
  }

  const count = modes.filter((m) => m === "allow" || m === "chat").length;
  const match = (name: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase());

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">Tool permissions</h4>
        <span className="text-meta text-muted-foreground">
          {count} automatic · {modes.filter((m) => m === "ask").length} ask ·{" "}
          {modes.filter((m) => m === "off").length} off
        </span>
      </div>
      <p className="text-meta text-muted-foreground">
        Automatic tools run without confirmation for everyone in this workspace.
        Automatic drafts can only use allowed reads. “Reads only” turns off
        every tool without a read-only classification.
      </p>
      {!tools.length ? (
        <p>No tools found. Test the connection to refresh.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Input
              className="min-w-32 flex-1"
              aria-label="Search tools"
              placeholder="Search tools…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setModes(tools.map(() => "chat"))}
            >
              Allow all in chat
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!tools.some((t) => t.readOnly)}
              onClick={() =>
                setModes(tools.map((t) => (t.readOnly ? "allow" : "off")))
              }
            >
              Reads only
            </Button>
          </div>
          <div className="max-h-80 divide-y overflow-auto">
            {tools.map((t, i) => (
              <div
                key={t.name}
                className={
                  match(t.name)
                    ? "flex items-center justify-between gap-2 py-2 text-ui"
                    : "hidden"
                }
              >
                <span className="min-w-0 wrap-anywhere">
                  {t.name}{" "}
                  {t.readOnly && (
                    <span className="text-meta text-muted-foreground">
                      Read-only
                    </span>
                  )}
                </span>
                <Select
                  aria-label={t.name}
                  name={"tool" + i}
                  className="h-8 shrink-0 bg-background px-2"
                  value={modes[i]}
                  items={t.readOnly ? permissions : writePermissions}
                  onValueChange={(mode) => setMode(i, mode)}
                />
              </div>
            ))}
            {!tools.some((t) => match(t.name)) && (
              <p className="py-2 text-ui text-muted-foreground">
                No matching tools
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
}
