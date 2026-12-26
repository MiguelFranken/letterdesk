"use client";

import {
  Terminal,
  ArrowUp,
  MessagesSquare,
  X,
  PenLine,
  AlignLeft,
  LoaderCircle,
} from "lucide-react";
import { useImperativeHandle, useEffect, useRef, useState } from "react";

import { reviewDraft, confirmDraft } from "@/actions/reviews";
import { measureComposer } from "@/components/workspace/composer-overlay";
import { ResizeHandle } from "@/components/workspace/resize-handle";
import { readDraft, summaryRequest, timelineStream } from "@/lib/agent/stream";
import type { AgentBlock, Step } from "@/lib/agent/stream";
import type { ReplyDraft } from "@/lib/drafts/store";
import { sessionFetch } from "@/lib/workspace/session-fetch";
import { Button } from "@letterdesk/ui/components/button";
import { IconButton } from "@letterdesk/ui/components/icon-button";
import { Textarea } from "@letterdesk/ui/components/textarea";
import { cn } from "@letterdesk/ui/lib/utils";
import { CopyButton } from "@letterdesk/ui/patterns/clipboard/copy-button";
import {
  Confirmation,
  ConfirmationActions,
  ConfirmationAction,
  ConfirmationRequest,
} from "@letterdesk/ui/patterns/conversation/confirmation";

import type { AttachDraft } from "../conversation/reply-draft";
import { Timeline } from "./timeline";
import { GeneratedUi } from "./ui-registry";

type Turn = {
  steps: Array<Step>;
  request: string;
  reply: string;
  messageId: string;
  kind: AgentBlock["kind"];
  original?: string;
  sent?: boolean;
  attached?: boolean;
};

type DraftSessionProps = {
  ref: React.Ref<AttachDraft>;
  suggestion?: ReplyDraft;
  recipient: string;
  enabled: boolean;
  sendReply: (text: string, id: string, original: string) => Promise<void>;
  servers: Array<{ id: string; name: string; status?: string }>;
  thread: string;
  subject: string;
  open: boolean;
  demo: boolean;
  dismiss: () => void;
};

export function DraftPanel({
  messageId,
  desktopOnly,
  onOpenChange,
  ...session
}: Omit<DraftSessionProps, "dismiss"> & {
  messageId: string;
  desktopOnly: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  function dismiss() {
    onOpenChange(false);
    document.getElementById("agent-trigger")?.focus();
  }

  return (
    <aside
      id="draft-panel"
      inert={!session.open}
      aria-label="Reply agent"
      className={cn(
        "agent-pane motion-safe:transition-pane relative flex min-h-0 shrink-0 flex-col border-t max-md:!w-full md:max-w-[var(--pane-max,35vw)] max-md:h-[54dvh] md:w-[clamp(20rem,28vw,28rem)] md:border-t-0 md:border-l",
        desktopOnly && "max-md:hidden",
      )}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          dismiss();
        }
      }}
    >
      <ResizeHandle
        side="right"
        onCollapsedChange={(collapsed) => onOpenChange(!collapsed)}
      />
      {/* Keep the measured pane mounted while resetting per-message state. */}
      <DraftSession key={messageId} {...session} dismiss={dismiss} />
    </aside>
  );
}

function DraftSession({
  ref,
  suggestion,
  recipient,
  enabled,
  sendReply,
  servers,
  thread,
  subject,
  open,
  demo,
  dismiss,
}: DraftSessionProps) {
  const disconnected = servers.filter(
    (s) => s.status === "reauthorization-required",
  );

  const [includeThread, setIncludeThread] = useState(true);
  const [approval, setApproval] = useState<{
    ticket: string;
    steps: Array<Step>;
    prompts: Array<string>;
    request: string;
  } | null>(null);

  const [historyStart, setHistoryStart] = useState(0);
  const [turns, setTurns] = useState<Array<Turn>>([]);
  const [attached, setAttached] = useState<Parameters<AttachDraft>[0]>();
  const [card, setCard] = useState<number>();
  const [sending, setSending] = useState(false);
  const [hasText, setHasText] = useState(false);
  const [pending, setPending] = useState<Turn>();
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const prepared = useRef<string | undefined>(undefined);
  const active = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const locked = sending || !!pending || !!approval;
  const stale =
    !!attached &&
    (attached.id !== suggestion?.id || attached.version !== suggestion.version);

  useImperativeHandle(ref, () => (draft, show) => {
    if (show) {
      field.current?.focus();
    }

    if (sending || (!show && draft.id !== attached?.id)) {
      return;
    }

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
  const hasDraft = !!working?.trim();
  useEffect(() => {
    if (!open || demo || locked || turns.length || stale) {
      return;
    }

    // Only prepare an idle Eve session for an open conversation. If a click
    // wins the race, send normally without waiting or replaying the request.
    const controller = new AbortController();

    async function prewarm() {
      const response = await sessionFetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        body: JSON.stringify({
          prewarm: true,
          demo: false,
          hasDraft,
          server: "all",
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          thread: includeThread ? thread : null,
        }),
      });

      if (response.ok) {
        const data: unknown = await response.json();
        if (
          !controller.signal.aborted &&
          data &&
          typeof data === "object" &&
          "prepared" in data &&
          typeof data.prepared === "string"
        ) {
          prepared.current = data.prepared;
        }
      }
    }

    const timer = setTimeout(() => void prewarm().catch(() => undefined), 80);

    return () => {
      clearTimeout(timer);
      controller.abort();
      prepared.current = undefined;
    };
  }, [
    demo,
    hasDraft,
    includeThread,
    locked,
    open,
    stale,
    thread,
    turns.length,
  ]);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (open) {
      field.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    if (open && follow.current && log.current) {
      log.current.scrollTop = log.current.scrollHeight;
    }
  }, [open, turns.length, pending, error, approval]);

  // Typing only needs to update the rest of the panel when sendability changes.
  function setText(value: string) {
    if (field.current) {
      field.current.value = value;
    }

    setHasText(Boolean(value.trim()));
  }

  function toggleThread() {
    // Earlier replies and generated cards can contain the entire exchange.
    setIncludeThread(!includeThread);
    setHistoryStart(turns.length);
    setCard(undefined);
    setError("");
    field.current?.focus();
  }

  async function ask(value: string, allow?: boolean) {
    const request = value.trim();
    if (!request || active.current || sending || (stale && !approval)) {
      return;
    }

    const ticket = prepared.current;
    prepared.current = undefined;
    const started = revision.current;
    const controller = new AbortController();
    active.current = controller;
    const messageId = crypto.randomUUID();
    follow.current = true;
    const previousSteps = approval?.steps ?? [];
    let steps = previousSteps;
    let frame = 0;
    let preview: AgentBlock = { kind: "pending", text: "" };

    function schedulePreview() {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          const { kind, text: reply } = preview;
          const snapshot = steps;
          setPending(
            (previous) =>
              previous && { ...previous, kind, reply, steps: snapshot },
          );
        });
      }
    }

    setPending({
      steps,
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
      const response = await sessionFetch("/api/draft", {
        method: "POST",
        headers: { Accept: timelineStream, "Content-Type": "application/json" },
        body: JSON.stringify({
          server: "all",
          prepared: ticket,
          decision: approval ? { ticket: approval.ticket, allow } : undefined,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          demo,
          thread: includeThread ? thread : null,
          request,
          currentDraft: working,
          history: turns
            .slice(Math.max(historyStart, turns.length - 4))
            .map((t) => ({
              request: t.request,
              reply: t.reply.slice(0, 6000),
            })),
        }),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(85_000),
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

      const data = await readDraft(
        response,
        (block) => {
          if (preview.kind !== "reply" || block.kind === "reply") {
            preview = block;
          }

          schedulePreview();
        },
        (updates) => {
          steps = updates;
          schedulePreview();
        },
        previousSteps,
      );

      if (started !== revision.current) {
        setError("Draft changed. Ask again using the latest text.");
        setText(request);

        return;
      }

      if (data.approval) {
        setApproval({ ...data.approval, request, steps });

        return;
      }

      const reply = data.reply;
      const kind = data.kind ?? (data.ready ? "reply" : "text");
      if (kind === "reply") {
        setCard(turns.length);
      }

      setTurns((prev) => [
        ...prev,
        {
          steps,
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
      cancelAnimationFrame(frame);
      active.current = null;
      setPending(undefined);
      field.current?.focus({ preventScroll: true });
    }
  }

  function editTurn(index: number, reply: string) {
    setTurns((previous) =>
      previous.map((turn, i) =>
        i === index
          ? { ...turn, original: turn.original ?? turn.reply, reply }
          : turn,
      ),
    );
  }

  function dismissTurn(index: number) {
    setTurns((previous) => previous.filter((_, i) => i !== index));
    setCard(undefined);
  }

  async function sendTurn(index: number) {
    const { messageId, reply, original = reply } = turns[index];
    setSending(true);
    try {
      if (attached) {
        const { ticket } = await reviewDraft({
          id: attached.id,
          version: attached.version,
          text: reply,
          original,
        });

        await confirmDraft(ticket);
      } else {
        await sendReply(reply.trim(), messageId, original);
      }

      setTurns((previous) =>
        previous.map((turn, i) =>
          i === index ? { ...turn, sent: true } : turn,
        ),
      );

      setCard(undefined);
      setAttached(undefined);
    } finally {
      setSending(false);
    }
  }

  // Preserve the row, editor and scroll position when the canonical result arrives.
  const showWelcome = !approval && !turns.length && !pending && !error;
  const rows = pending ? [...turns, pending] : turns;
  const activeCard = pending?.kind === "reply" ? turns.length : card;
  const bubble =
    "ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-selected px-3.5 py-2 whitespace-pre-wrap wrap-anywhere";

  return (
    <>
      <header className="flex min-h-toolbar items-center gap-2 border-b px-4">
        <h2 className="flex-1 font-medium">Ask AI</h2>
        <IconButton icon={X} label="Close agent" onClick={dismiss} />
      </header>
      <div
        ref={log}
        onScroll={(event) => {
          const pane = event.currentTarget;
          follow.current =
            pane.scrollHeight - pane.scrollTop - pane.clientHeight < 32;
        }}
        role="log"
        aria-label="Drafting conversation"
        className="composer-log min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 leading-6"
      >
        {!includeThread && showWelcome && (
          <p className="text-body">How can I help?</p>
        )}
        {includeThread && showWelcome && (
          <div className="flex flex-col items-start gap-2">
            <p className="mb-1 text-body">
              How can I help with this conversation?
            </p>
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() =>
                void ask(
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
              onClick={() => void ask(summaryRequest)}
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
              steps,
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
                    <span className="mr-2 text-meta font-medium text-identity">
                      @Draft
                    </span>
                  )}
                  {request}
                </p>
                <Timeline
                  steps={steps}
                  streaming={streaming}
                  card={kind === "reply"}
                  answer={reply}
                >
                  {kind === "pending" ? (
                    !steps.length && (
                      <p
                        role="status"
                        className="flex items-center gap-2 text-ui text-muted-foreground"
                      >
                        <LoaderCircle
                          size={14}
                          className="motion-safe:animate-spin"
                        />{" "}
                        {usedDraft ? "Reading draft…" : "Preparing response…"}
                      </p>
                    )
                  ) : kind === "reply" && (i === activeCard || sent) ? (
                    <GeneratedUi
                      submitted={!!sent}
                      streaming={streaming}
                      text={reply}
                      recipient={recipient}
                      disabled={
                        !enabled || stale || (!includeThread && !attached)
                      }
                      locked={locked}
                      copy={<CopyButton label="Copy response" value={reply} />}
                      edit={(value) => editTurn(i, value)}
                      dismiss={() => dismissTurn(i)}
                      send={() => sendTurn(i)}
                    />
                  ) : (
                    <div className="group/answer flex flex-col items-start gap-1">
                      <p className="whitespace-pre-wrap wrap-anywhere text-body">
                        {reply}
                      </p>
                      {!streaming && (
                        <CopyButton
                          label="Copy response"
                          value={reply}
                          className="-ml-2 pointer-fine:opacity-0 pointer-fine:group-hover/answer:opacity-100 pointer-fine:focus-visible:opacity-100"
                        />
                      )}
                    </div>
                  )}
                </Timeline>
              </div>
            );
          },
        )}
        {approval && (
          <div className="space-y-4">
            <p className={bubble}>{approval.request}</p>
            <Timeline
              steps={approval.steps}
              streaming={false}
              card={false}
              answer=""
            >
              {null}
            </Timeline>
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
                        <details className="mt-1 text-meta text-muted-foreground">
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
                <p className="text-meta text-muted-foreground">
                  Only for this request.
                </p>
              </ConfirmationRequest>
              <ConfirmationActions>
                <ConfirmationAction
                  variant="outline"
                  onClick={() => void ask(approval.request, false)}
                >
                  Deny
                </ConfirmationAction>
                <ConfirmationAction
                  onClick={() => void ask(approval.request, true)}
                >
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
      <div
        ref={measureComposer}
        className="composer-overlay shrink-0 px-3 pb-3 md:pb-6"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(field.current?.value ?? "");
          }}
          className="pointer-events-auto max-h-[35dvh] overflow-y-auto rounded-xl border border-input bg-elevated/70 p-3 backdrop-blur-md focus-within:border-ring md:max-h-[60dvh]"
        >
          {disconnected.length > 0 && (
            <p className="mb-2 text-meta text-warning">
              Ask a workspace owner to reconnect{" "}
              {disconnected.map((s) => s.name).join(", ")}.
            </p>
          )}
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={locked}
              aria-label={
                includeThread ? "Remove thread context" : "Add thread context"
              }
              title={subject}
              onClick={toggleThread}
              className={cn(
                "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2 py-1 text-meta font-medium hover:border-ring [&_svg]:shrink-0",
                includeThread
                  ? "bg-selected"
                  : "border-dashed text-muted-foreground",
              )}
            >
              <MessagesSquare size={12} />
              <span className="truncate">
                {includeThread ? "Conversation" : "Add thread"}
              </span>
              {includeThread && <X size={12} />}
            </button>
            {attached && (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full border bg-selected px-2 py-1 text-meta font-medium hover:border-ring"
                disabled={locked}
                aria-label="Remove draft context"
                onClick={() => {
                  setAttached(undefined);
                  setHistoryStart(turns.length);
                  setCard(undefined);
                  field.current?.focus();
                }}
              >
                <PenLine size={12} /> Draft <X size={12} />
              </button>
            )}
            {stale && (
              <span role="alert" className="text-meta text-warning">
                Draft changed. Reattach it or remove the context.
              </span>
            )}
          </div>
          <Textarea
            ref={field}
            aria-label="Ask the agent"
            maxLength={2000}
            readOnly={locked}
            onChange={(e) => setHasText(Boolean(e.target.value.trim()))}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void ask(field.current?.value ?? "");
              }
            }}
            placeholder={
              attached || card !== undefined
                ? "Ask for a revision…"
                : includeThread
                  ? "Ask about this thread…"
                  : "Ask AI…"
            }
            className="min-h-10 max-h-32 focus-visible:outline-none"
          />
          <div className="flex items-center justify-end">
            <Button
              type="submit"
              size="icon"
              className="rounded-full"
              aria-label="Send to agent"
              disabled={!hasText || locked || stale}
            >
              <ArrowUp />
            </Button>
          </div>
        </form>
      </div>
    </>
  );
}
