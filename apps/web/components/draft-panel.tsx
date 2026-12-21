"use client";
import { GeneratedUi } from "./ui-registry";
import type { AttachDraft } from "./reply-draft";
import type { ReplyDraft } from "@/lib/reply-drafts";
import { reviewDraft, confirmDraft } from "@/app/actions";
import { draftStream, readDraft, type AgentBlock } from "@/lib/draft-stream";
import { ResizeHandle } from "@/components/resize-handle";
import { useImperativeHandle, useEffect, useRef, useState } from "react";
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

type Turn = {
  request: string;
  reply: string;
  messageId: string;
  kind: AgentBlock["kind"];
  original?: string;
  sent?: boolean;
  attached?: boolean;
};

function CopyButton({ reply, always }: { reply: string; always?: boolean }) {
  const [status, setStatus] = useState("Copy");
  useEffect(() => {
    if (status === "Copy") return;
    const timer = setTimeout(() => setStatus("Copy"), 2000);
    return () => clearTimeout(timer);
  }, [status]);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Copy response"
        title={status}
        className={
          always
            ? undefined
            : "-ml-2 pointer-fine:opacity-0 pointer-fine:group-hover/answer:opacity-100 pointer-fine:focus-visible:opacity-100"
        }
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
    </>
  );
}

export function DraftPanel({
  ref,
  suggestion,
  recipient,
  enabled,
  sendReply,
  servers,
  thread,
  subject,
  open,
  desktopOnly,
  demo,
  close,
}: {
  ref: React.Ref<AttachDraft>;
  suggestion?: ReplyDraft;
  recipient: string;
  enabled: boolean;
  sendReply: (text: string, id: string, original: string) => Promise<void>;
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
  const [attached, setAttached] = useState<Parameters<AttachDraft>[0]>();
  const [card, setCard] = useState<number>();
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<Turn>();
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const locked = sending || !!pending || !!approval;
  const stale =
    !!attached &&
    (attached.id !== suggestion?.id || attached.version !== suggestion.version);
  useImperativeHandle(ref, () => (draft, show) => {
    if (show) field.current?.focus();
    if (sending || (!show && draft.id !== attached?.id)) return;
    if (!show && attached?.body === draft.body) {
      setAttached(draft);
      return;
    }
    // A newer bubble edit wins even if Eve is still streaming a previous revision.
    revision.current++;
    setApproval(null);
    setAttached(draft);
    setCard(undefined);
  });
  const working = card === undefined ? attached?.body : turns[card].reply;
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, turns.length, pending, error, approval]);
  function dismiss() {
    close();
    document.getElementById("agent-trigger")?.focus();
  }
  async function ask(value: string, allow?: boolean) {
    const request = value.trim();
    if (!request || active.current || sending || (stale && !approval)) return;
    const started = revision.current;
    const controller = new AbortController();
    active.current = controller;
    const messageId = crypto.randomUUID();
    setPending({
      request,
      messageId,
      kind: "pending",
      reply: "",
      attached: !!attached,
    });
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
          currentDraft: working,
          history: turns.slice(-4).map((t) => ({
            request: t.request,
            reply: t.reply.slice(0, 6000),
          })),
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
                  ? "Connector unavailable. Ask a workspace owner to reconnect it."
                  : response.status === 503
                    ? "The agent is not configured."
                    : "Couldn’t draft a reply. Try again.",
        );
        setText(request);
        return;
      }
      const data = await readDraft(response, ({ kind, text }) =>
        setPending(
          (previous) => previous && { ...previous, kind, reply: text },
        ),
      );
      if (started !== revision.current) {
        setError("Draft changed. Ask again using the latest text.");
        setText(request);
        return;
      }
      if (data.approval) {
        setApproval({ ...data.approval, request });
        return;
      }
      const reply = data.reply;
      const kind = data.kind ?? (data.ready ? "reply" : "text");
      if (kind === "reply") setCard(turns.length);
      setTurns((prev) => [
        ...prev,
        {
          request,
          reply,
          messageId,
          kind,
          attached: !!attached,
        },
      ]);
    } catch {
      setError("Couldn’t reach the agent. Try again.");
      setText(request);
    } finally {
      active.current = null;
      setPending(undefined);
      field.current?.focus({ preventScroll: true });
    }
  }
  // Preserve the row, editor and scroll position when the canonical result arrives.
  const rows = pending ? [...turns, pending] : turns;
  const activeCard = pending?.kind === "reply" ? turns.length : card;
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
              onClick={() =>
                ask(
                  attached
                    ? "Please refine this draft."
                    : "Please prepare a response.",
                )
              }
            >
              <PenLine />
              {attached ? "Refine draft" : "Draft a reply"}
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
        {rows.map(
          (
            {
              request,
              reply,
              original,
              kind,
              messageId,
              sent,
              attached: usedDraft,
            },
            i,
          ) => {
            const streaming = i === turns.length;
            return (
              <div key={messageId} className="space-y-4">
                <p className={bubble}>
                  {usedDraft && (
                    <span className="mr-2 text-xs font-medium text-identity">
                      @Draft
                    </span>
                  )}
                  {request}
                </p>
                {kind === "pending" ? (
                  <p
                    role="status"
                    className="flex items-center gap-2 text-ui text-muted-foreground"
                  >
                    <LoaderCircle
                      size={14}
                      className="motion-safe:animate-spin"
                    />{" "}
                    Working…
                  </p>
                ) : kind === "reply" && (i === activeCard || sent) ? (
                  <GeneratedUi
                    submitted={!!sent}
                    streaming={streaming}
                    text={reply}
                    recipient={recipient}
                    disabled={!enabled || stale}
                    locked={locked}
                    copy={<CopyButton reply={reply} always />}
                    edit={(value) =>
                      setTurns((prev) =>
                        prev.map((turn, index) =>
                          index === i
                            ? {
                                ...turn,
                                original: turn.original ?? turn.reply,
                                reply: value,
                              }
                            : turn,
                        ),
                      )
                    }
                    dismiss={() => {
                      setTurns((prev) =>
                        prev.filter((_, index) => index !== i),
                      );
                      setCard(undefined);
                    }}
                    send={async () => {
                      setSending(true);
                      try {
                        if (attached) {
                          const { ticket } = await reviewDraft({
                            id: attached.id,
                            version: attached.version,
                            text: reply,
                            original: original ?? reply,
                          });
                          await confirmDraft(ticket);
                        } else
                          await sendReply(
                            reply.trim(),
                            messageId,
                            original ?? reply,
                          );
                        setTurns((prev) =>
                          prev.map((turn, index) =>
                            index === i ? { ...turn, sent: true } : turn,
                          ),
                        );
                        setCard(undefined);
                        setAttached(undefined);
                      } finally {
                        setSending(false);
                      }
                    }}
                  />
                ) : (
                  <div className="group/answer flex flex-col items-start gap-1">
                    <p className="whitespace-pre-wrap wrap-anywhere text-body">
                      {reply}
                    </p>
                    {!streaming && <CopyButton reply={reply} />}
                  </div>
                )}
              </div>
            );
          },
        )}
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
        {attached && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border bg-selected px-2 py-1 text-xs font-medium hover:border-ring"
              disabled={locked}
              aria-label="Remove draft context"
              onClick={() => {
                setAttached(undefined);
                setCard(undefined);
                field.current?.focus();
              }}
            >
              <PenLine size={12} /> Draft <X size={12} />
            </button>
            {stale && (
              <span role="alert" className="text-xs text-warning">
                Draft changed. Reattach it or remove the context.
              </span>
            )}
          </div>
        )}
        <Textarea
          ref={field}
          aria-label="Ask the agent"
          maxLength={2000}
          readOnly={locked}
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
            attached || turns.length
              ? "Ask for a revision…"
              : "Ask about this thread…"
          }
          className="min-h-10 max-h-32 focus-visible:outline-none"
        />
        <div className="flex items-center justify-between">
          {activeServers.length ? (
            <select
              aria-label="MCP connector"
              className="max-w-48 truncate bg-elevated text-xs text-body"
              value={server}
              disabled={!!pending || !!approval}
              onChange={(e) => setServer(e.target.value)}
            >
              <option value="all">All connectors</option>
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
            disabled={!text.trim() || locked || stale}
          >
            <ArrowUp />
          </Button>
        </div>
      </form>
    </aside>
  );
}
