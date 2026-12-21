"use client";
import { draftStream, readDraft } from "@/lib/draft-stream";
import { ResizeHandle } from "@/components/resize-handle";
import { useEffect, useRef, useState } from "react";
import {
  Terminal,
  ArrowUp,
  Check,
  Copy,
  MousePointer2,
  X,
  PenLine,
  AlignLeft,
  LoaderCircle,
} from "lucide-react";
import {
  Confirmation,
  ConfirmationActions,
  ConfirmationAction,
  ConfirmationRequest,
} from "@letterdesk/ui/components/confirmation";
import { Button } from "@letterdesk/ui/components/button";
import { Textarea } from "@letterdesk/ui/components/textarea";
import { cn } from "@letterdesk/ui/lib/utils";
import { Tool } from "./workspace";

type Turn = { request: string; reply: string };
function Answer({ reply }: { reply: string }) {
  const [status, setStatus] = useState("Copy");
  useEffect(() => {
    if (status === "Copy") return;
    const timer = setTimeout(() => setStatus("Copy"), 2000);
    return () => clearTimeout(timer);
  }, [status]);
  return (
    <div className="group/answer flex flex-col items-start gap-1">
      <p className="whitespace-pre-wrap wrap-anywhere text-body">{reply}</p>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Copy response"
        title={status}
        className="-ml-2 pointer-fine:opacity-0 pointer-fine:group-hover/answer:opacity-100 pointer-fine:focus-visible:opacity-100"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(reply);
            setStatus("Copied");
          } catch {
            setStatus("Select text to copy");
          }
        }}
      >
        {status === "Copied" ? <Check /> : <Copy />}
      </Button>
      <span
        aria-live="polite"
        className={
          status === "Select text to copy"
            ? "text-xs text-muted-foreground"
            : "sr-only"
        }
      >
        {status}
      </span>
    </div>
  );
}

export function DraftPanel({
  servers,
  thread,
  subject,
  open,
  desktopOnly,
  demo,
  close,
}: {
  servers: { id: string; name: string; status?: string }[];
  thread: string;
  subject: string;
  open: boolean;
  desktopOnly: boolean;
  demo: boolean;
  close: () => void;
}) {
  const activeServers = servers.filter(
    (s) => s.status !== "reauthorization-required",
  );
  const [server, setServer] = useState(activeServers.length ? "all" : "");
  const [approval, setApproval] = useState<{
    ticket: string;
    prompts: string[];
    request: string;
  } | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, turns, pending, preview, error, approval]);
  function dismiss() {
    close();
    document.getElementById("agent-trigger")?.focus();
  }
  async function ask(value: string, allow?: boolean) {
    const request = value.trim();
    if (!request || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(request);
    setApproval(null);
    setText("");
    setError("");
    try {
      const response = await fetch("/api/draft", {
        method: "POST",
        headers: { Accept: draftStream, "Content-Type": "application/json" },
        body: JSON.stringify({
          server: server || undefined,
          decision: approval ? { ticket: approval.ticket, allow } : undefined,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          demo,
          thread,
          request,
          history: turns
            .slice(-4)
            .map((t) => ({ ...t, reply: t.reply.slice(0, 6000) })),
        }),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(85000),
        ]),
      });
      if (!response.ok) {
        setError(
          response.status === 429
            ? "Too many requests. Try again in a minute."
            : response.status === 403 && demo
              ? "Sign in to use the agent outside local development."
              : response.status === 401
                ? "Sign in again to continue."
                : response.status === 409
                  ? "Integration unavailable. Ask a workspace owner to reconnect it."
                  : response.status === 503
                    ? "The agent is not configured."
                    : "Couldn’t draft a reply. Try again.",
        );
        setText(request);
        return;
      }
      const data = await readDraft(response, (delta) =>
        setPreview((previous) => previous + delta),
      );
      if (data.approval) {
        setApproval({ ...data.approval, request });
        return;
      }
      const reply = data.reply;
      setTurns((prev) => [...prev, { request, reply }]);
    } catch {
      setError("Couldn’t reach the agent. Try again.");
      setText(request);
    } finally {
      active.current = null;
      setPreview("");
      setPending("");
      field.current?.focus({ preventScroll: true });
    }
  }
  const bubble =
    "ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-selected px-3.5 py-2 whitespace-pre-wrap wrap-anywhere";
  return (
    <aside
      id="draft-panel"
      aria-label="Reply agent"
      className={cn(
        "relative min-h-0 shrink-0 flex-col border-t max-md:!w-full md:max-w-[var(--pane-max,35vw)] max-md:h-[54dvh] md:w-[clamp(20rem,28vw,28rem)] md:border-t-0 md:border-l",
        open ? "flex" : "hidden",
        desktopOnly && "max-md:hidden",
      )}
      onKeyDown={(e) => {
        if (e.key === "Escape") dismiss();
      }}
    >
      <ResizeHandle side="right" />
      <header className="flex min-h-toolbar items-center gap-2 border-b px-4">
        <MousePointer2 size={16} aria-hidden />
        <h2 className="font-medium">Agent</h2>
        <span className="text-muted-foreground">/</span>
        <span
          className="min-w-0 flex-1 truncate text-ui text-muted-foreground"
          title={subject}
        >
          {subject}
        </span>
        <Tool icon={X} label="Close agent" onClick={dismiss} />
      </header>
      <div
        ref={log}
        role="log"
        aria-label="Drafting conversation"
        className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 leading-6"
      >
        {!approval && !turns.length && !pending && !error && (
          <div className="flex flex-col items-start gap-2">
            <p className="mb-1 text-body">
              How can I help with this conversation?
            </p>
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => ask("Please prepare a response.")}
            >
              <PenLine />
              Draft a reply
            </Button>
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => ask("Summarize this conversation.")}
            >
              <AlignLeft />
              Summarize thread
            </Button>
          </div>
        )}
        {turns.map(({ request, reply }, i) => (
          <div key={i} className="space-y-4">
            <p className={bubble}>{request}</p>
            <Answer reply={reply} />
          </div>
        ))}
        {approval && (
          <div className="space-y-4">
            <p className={bubble}>{approval.request}</p>
            <Confirmation>
              <ConfirmationRequest>
                {approval.prompts.map((prompt, index) => {
                  const [name, ...args] = prompt.split("\n");
                  return (
                    <div key={index}>
                      <div className="flex items-start gap-2 font-medium">
                        <Terminal className="mt-0.5 size-4 shrink-0" />
                        <span>Run {name}?</span>
                      </div>
                      {args.length > 0 && (
                        <details className="mt-1 text-xs text-muted-foreground">
                          <summary className="cursor-pointer hover:text-foreground">
                            View arguments
                          </summary>
                          <pre className="mt-2 max-h-40 overflow-auto rounded-md bg-background p-2 whitespace-pre-wrap wrap-anywhere">
                            {args.join("\n")}
                          </pre>
                        </details>
                      )}
                    </div>
                  );
                })}
                <p className="text-xs text-muted-foreground">
                  Only for this request.
                </p>
              </ConfirmationRequest>
              <ConfirmationActions>
                <ConfirmationAction
                  variant="outline"
                  onClick={() => ask(approval.request, false)}
                >
                  Deny
                </ConfirmationAction>
                <ConfirmationAction onClick={() => ask(approval.request, true)}>
                  {approval.prompts.length > 1 ? "Approve all" : "Approve"}
                </ConfirmationAction>
              </ConfirmationActions>
            </Confirmation>
          </div>
        )}
        {pending && (
          <>
            <p className={bubble}>{pending}</p>
            {preview ? (
              <p className="whitespace-pre-wrap wrap-anywhere text-body">
                {preview}
              </p>
            ) : (
              <p
                role="status"
                className="flex items-center gap-2 text-ui text-muted-foreground"
              >
                <LoaderCircle size={14} className="motion-safe:animate-spin" />
                Working…
              </p>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-ui text-warning">
            {error}
          </p>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
        className="m-3 mt-0 rounded-xl border border-input bg-elevated p-3 focus-within:border-ring md:mb-6"
      >
        {servers.length > activeServers.length && (
          <p className="mb-2 text-xs text-warning">
            Ask a workspace owner to reconnect{" "}
            {servers
              .filter((s) => s.status === "reauthorization-required")
              .map((s) => s.name)
              .join(", ")}
            .
          </p>
        )}
        <Textarea
          ref={field}
          aria-label="Ask the agent"
          maxLength={2000}
          readOnly={!!pending || !!approval}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void ask(text);
            }
          }}
          placeholder={
            turns.length ? "Ask for a revision…" : "Ask about this thread…"
          }
          className="min-h-10 max-h-32 focus-visible:outline-none"
        />
        <div className="flex items-center justify-between">
          {activeServers.length ? (
            <select
              aria-label="MCP integration"
              className="max-w-48 truncate bg-elevated text-xs text-body"
              value={server}
              disabled={!!pending || !!approval}
              onChange={(e) => setServer(e.target.value)}
            >
              <option value="all">All integrations</option>
              <option value="">Thread only</option>
              {activeServers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-muted-foreground">GPT-6 Luna</span>
          )}
          <Button
            type="submit"
            size="icon"
            className="rounded-full"
            aria-label="Send to agent"
            disabled={!text.trim() || !!pending || !!approval}
          >
            <ArrowUp />
          </Button>
        </div>
      </form>
    </aside>
  );
}
