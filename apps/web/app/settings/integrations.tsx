"use client";
import { useState, useRef, useTransition } from "react";
import { Plus, Trash2, ChevronRight, Server, LoaderCircle } from "lucide-react";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import type { list } from "@/lib/mcp/store";
import { integrationAction } from "./integration-actions";

type Action = Parameters<typeof integrationAction>[0];
type Rows = Awaited<ReturnType<typeof list>>;
const labels = {
  pending: "Awaiting consent",
  connected: "Connected",
  disabled: "Disabled",
  failed: "Authorization failed",
  "reauthorization-required": "Reconnect required",
};
export function Integrations({
  servers,
  status,
  callback,
}: {
  servers: Rows;
  status?: string;
  callback: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [direct, setDirect] = useState(false);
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
        const result = await integrationAction(action);
        if ("location" in result) {
          if (result.location) {
            if (
              result.location.code &&
              !window.confirm(
                "Continue to Vercel Connect? Check that the consent page shows " +
                  result.location.code +
                  ".",
              )
            )
              return;
            window.location.assign(result.location.url);
            return;
          }
          setNotice(
            "Could not start authorization. Check the URL and provider registration, or try direct OAuth.",
          );
        } else setNotice(result.message);
        dialog.current?.close();
      } catch {
        const message =
          "Could not update this integration. Check your permissions and the public HTTPS address.";
        if (dialog.current?.open) setError(message);
        else setNotice(message);
      }
    });
  }
  return (
    <section id="integrations" className="mt-8 scroll-mt-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-heading">Integrations</h2>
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
      <div className="divide-y rounded-xl border bg-panel">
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
          <details key={s.id} className="group">
            <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-muted">
              <Server className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {s.url}
                </span>
              </span>
              <span
                className={
                  s.status === "connected"
                    ? "text-xs text-identity"
                    : "text-xs text-muted-foreground"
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
                    {s.status === "disabled"
                      ? "Test and enable"
                      : "Test connection"}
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
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Remove " + s.name + " for everyone in this workspace?",
                      )
                    )
                      run({ kind: "remove", id: s.id });
                  }}
                >
                  <Trash2 />
                  Remove
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {s.provider === "direct"
                  ? "Direct OAuth"
                  : "Vercel Connect"} ·{" "}
                {s.tools.length} tools
                {s.scopes.length
                  ? (s.provider === "direct"
                      ? " · Granted "
                      : " · Requested ") + s.scopes.join(", ")
                  : ""}
              </p>
              {s.status === "connected" && (
                <form
                  key={s.version}
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    run({
                      kind: "configure",
                      id: s.id,
                      version: s.version,
                      name: String(form.get("name")),
                      modes: s.tools.map((t, i) => ({
                        name: t.name,
                        mode: form.get("tool" + i) as "allow" | "ask" | "off",
                      })),
                    });
                  }}
                >
                  <label className="block text-ui">
                    Connection name
                    <Input
                      required
                      className="mt-1"
                      name="name"
                      maxLength={64}
                      defaultValue={s.name}
                    />
                  </label>
                  <h4 className="font-medium">Tool permissions</h4>
                  <p className="text-xs text-muted-foreground">
                    All members share this account. Only allow automatic reads
                    if you trust the provider’s read-only labels.
                  </p>
                  {!s.tools.length && (
                    <p>No tools found. Test the connection to refresh.</p>
                  )}
                  <div className="max-h-80 divide-y overflow-auto">
                    {s.tools.map((t, i) => (
                      <label
                        key={t.name}
                        className="flex items-center justify-between gap-2 py-2 text-ui"
                      >
                        <span className="wrap-anywhere">{t.name}</span>
                        <select
                          name={"tool" + i}
                          defaultValue={t.mode}
                          className="rounded-md border bg-background p-1.5"
                        >
                          <option value="off">Off</option>
                          <option value="ask">Ask every time</option>
                          {t.readOnly && (
                            <option value="allow">Allow reads</option>
                          )}
                        </select>
                      </label>
                    ))}
                  </div>
                  <Button disabled={pending} type="submit">
                    Save changes
                  </Button>
                </form>
              )}
            </div>
          </details>
        ))}
      </div>
      <p
        role="status"
        className="mt-2 flex items-center gap-2 text-ui text-muted-foreground"
      >
        {pending ? (
          <>
            <LoaderCircle className="size-4 animate-spin" />
            Updating integration…
          </>
        ) : (
          notice
        )}
      </p>
      <dialog
        ref={dialog}
        aria-labelledby="add-server"
        className="m-auto w-full max-w-md rounded-xl border bg-panel p-5 text-foreground backdrop:bg-black/60"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            run({
              kind: "add",
              name: String(data.get("name")),
              url: String(data.get("url")),
              direct,
              scopes: String(data.get("scopes") ?? "")
                .split(/\s+/)
                .filter(Boolean),
              clientId: String(data.get("clientId") ?? ""),
            });
          }}
        >
          <h3 id="add-server" className="text-lg font-heading">
            Add an MCP server
          </h3>
          <p className="text-ui text-muted-foreground">
            Everyone in this workspace will use the account you authorize.
            Connect only trusted servers.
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
          <label className="flex items-center gap-2 text-ui">
            <input
              type="checkbox"
              checked={direct}
              onChange={(e) => setDirect(e.target.checked)}
            />
            Use direct OAuth instead of Vercel Connect
          </label>
          {!direct && (
            <details className="text-ui">
              <summary className="cursor-pointer text-muted-foreground">
                Advanced
              </summary>
              <label className="block mt-3">
                Requested scopes (optional)
                <Input
                  name="scopes"
                  className="mt-2"
                  placeholder="Separate scopes with spaces"
                />
              </label>
            </details>
          )}
          {direct && (
            <>
              <label className="block text-ui">
                Public client ID (optional)
                <Input
                  name="clientId"
                  className="mt-2"
                  placeholder="Register automatically"
                />
              </label>
              <p className="text-xs text-muted-foreground">
                Callback URL{" "}
                <code className="select-all wrap-anywhere">{callback}</code>
              </p>
            </>
          )}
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
