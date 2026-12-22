import { SettlementTimer } from "./settlement-timer";
import { X } from "lucide-react";
import { ReplySuggestion } from "./reply-draft";
import { memo, useEffect, useState, useTransition } from "react";
import type { InternalNote } from "@/db/schema";
import { NoteEntry, type NoteEditor } from "./internal-note";
import {
  Message as ChatMessage,
  MessageContent,
  MessageHeader,
} from "@letterdesk/ui/components/message";
import {
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerItem,
  MessageScrollerButton,
} from "@letterdesk/ui/components/message-scroller";
import { Bubble, BubbleContent } from "@letterdesk/ui/components/bubble";
import { cn } from "@letterdesk/ui/lib/utils";
import {
  SquareMenu,
  PanelLeftOpen,
  MousePointer2,
  RotateCcw,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Check,
  TriangleAlert,
  Mail,
  Reply,
  ArrowUp,
  LockKeyhole,
  Lock,
  SearchX,
  LoaderCircle,
} from "lucide-react";
import { Badge } from "@letterdesk/ui/components/badge";
import { Button } from "@letterdesk/ui/components/button";
import { Textarea } from "@letterdesk/ui/components/textarea";
import { Avatar, Tool } from "./workspace";
import type { Message } from "@/lib/mail";

export function ConversationBar({
  details,
  agent,
  toggleAgent,
  openSidebar,
  deadline,
  cancel,
  settled,
  changeState,
  busy,
  position,
  total,
  move,
  back,
}: {
  details?: React.ReactNode;
  agent: boolean;
  toggleAgent: () => void;
  openSidebar?: () => void;
  deadline?: string;
  cancel: () => void;
  settled: boolean;
  changeState: () => void;
  busy: boolean;
  position: number;
  total: number;
  move: (step: number) => void;
  back: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    if (!showDetails) return;
    function close(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="menu"]')) return;
      setShowDetails(false);
      document.getElementById("details-trigger")?.focus();
    }
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [showDetails]);

  return (
    <>
      <header className="flex min-h-toolbar shrink-0 items-center gap-0 border-b px-1 sm:gap-1 md:px-3 lg:gap-2">
        <Tool
          label="Back"
          icon={ArrowLeft}
          onClick={back}
          className="md:hidden"
        />
        {openSidebar && (
          <Tool
            icon={PanelLeftOpen}
            label="Open sidebar"
            className="hidden md:inline-flex"
            onClick={openSidebar}
          />
        )}
        <Mail
          aria-hidden
          size={16}
          className="hidden text-muted-foreground md:block"
        />
        <span
          className={cn("hidden font-medium text-body", !agent && "lg:inline")}
        >
          Conversation
        </span>
        <Button variant="ghost" onClick={changeState} disabled={busy}>
          {settled ? <RotateCcw /> : <Check />}
          {settled ? "Reopen" : "Settle"}
          {!settled && deadline && <SettlementTimer deadline={deadline} />}
        </Button>
        {!settled && deadline && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cancel automatic settlement"
            title="Keep open"
            onClick={cancel}
            disabled={busy}
          >
            <X />
          </Button>
        )}
        <span className="ml-auto mr-1 max-sm:sr-only font-mono text-xs text-muted-foreground">
          {position + 1} / {total}
        </span>
        <div className="ml-auto flex max-[410px]:[&_button]:w-8 sm:ml-0">
          <Tool
            label="Previous conversation"
            onClick={() => move(-1)}
            disabled={position <= 0}
            icon={ChevronUp}
          />
          <Tool
            label="Next conversation"
            onClick={() => move(1)}
            disabled={position >= total - 1}
            icon={ChevronDown}
          />
        </div>
        <Button
          id="agent-trigger"
          aria-label="Agent"
          className="max-sm:size-11 max-sm:px-0"
          aria-expanded={agent}
          aria-controls="draft-panel"
          variant="ghost"
          onClick={toggleAgent}
        >
          <MousePointer2 />
          <span className="max-sm:hidden">Agent</span>
        </Button>
        {details && (
          <Button
            id="details-trigger"
            aria-label="Conversation details"
            aria-controls="conversation-details"
            aria-expanded={showDetails}
            title="Conversation details"
            variant="ghost"
            size="icon"
            className="aria-expanded:bg-selected aria-expanded:text-foreground"
            onClick={() => setShowDetails(!showDetails)}
          >
            <SquareMenu />
          </Button>
        )}
      </header>
      {showDetails && details}
    </>
  );
}

const dateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

function ChatEntry({ message: m }: { message: Message }) {
  const [recent, setRecent] = useState(m.status === "pending");
  useEffect(() => {
    if (m.status !== "sent" || !recent) return;
    const timer = setTimeout(() => setRecent(false), 1800);
    return () => clearTimeout(timer);
  }, [m.status, recent]);
  const own = m.status !== "received";
  const align = own ? "end" : "start";
  const date = new Date(m.created_at);
  return (
    <article>
      <ChatMessage align={align} className="items-start gap-2.5">
        <Avatar email={m.sender} own={own} />
        <MessageContent
          className={cn("gap-1", own ? "items-end" : "items-start")}
        >
          <MessageHeader
            className={cn("h-7 gap-2 px-0", own && "flex-row-reverse")}
          >
            <span
              className="truncate text-ui font-heading text-body"
              title={m.sender}
            >
              {own ? "You" : m.sender}
            </span>
            <span className="sr-only">
              From {m.sender} to {m.recipient}
            </span>
            <time
              dateTime={m.created_at}
              title={date.toUTCString()}
              className="shrink-0 font-normal tabular-nums"
            >
              {clock.format(date)}
              <span className="sr-only"> UTC</span>
            </time>
            {m.status === "sent" && (
              <span
                className={cn(
                  "text-identity motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-out",
                  !recent && "opacity-0",
                )}
              >
                <Check size={14} aria-hidden />
                <span className="sr-only">Sent</span>
              </span>
            )}
            {m.status === "pending" && (
              <span role="status">
                <LoaderCircle size={14} className="motion-safe:animate-spin" />
                <span className="sr-only">Sending</span>
              </span>
            )}
          </MessageHeader>
          <Bubble
            align={align}
            variant={own ? "outgoing" : "muted"}
            className="max-w-[95%] sm:max-w-[84%]"
          >
            <BubbleContent
              className={cn(
                "border-border px-3.5 py-2.5 text-reading leading-6 whitespace-pre-wrap text-body wrap-anywhere",
                own ? "rounded-tr-sm" : "rounded-tl-sm",
              )}
            >
              {m.body}
            </BubbleContent>
          </Bubble>
          {m.status === "failed" && (
            <Badge variant="destructive">
              <TriangleAlert />
              Delivery unconfirmed · check before sending again
            </Badge>
          )}
        </MessageContent>
      </ChatMessage>
    </article>
  );
}

export const History = memo(function History({
  attachDraft,
  suggestion,
  editor,
  canSend,
  notes,
  current,
  thread,
}: {
  editor?: string;
  attachDraft: import("./reply-draft").AttachDraft;
  suggestion?: import("@/lib/reply-drafts").ReplyDraft;
  canSend: boolean;
  current: Message;
  notes: InternalNote[];
  thread: Message[];
}) {
  const entries: (Message | InternalNote)[] = thread.slice().reverse();
  if (notes.length) {
    entries.push(...notes);
    entries.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  return (
    <>
      <div className="shrink-0 px-3 pt-5 pb-2 sm:px-8 lg:px-12">
        <h2
          tabIndex={-1}
          id="subject"
          title={current.subject}
          className="mx-auto line-clamp-2 max-w-reading text-lg leading-tight font-heading tracking-tight wrap-anywhere md:text-xl"
        >
          {current.subject || "(No subject)"}
        </h2>
      </div>
      <MessageScrollerProvider
        key={current.thread}
        defaultScrollPosition="end"
        autoScroll
      >
        <MessageScroller className="flex-1">
          <MessageScrollerViewport
            aria-label="Message history"
            role="region"
            tabIndex={0}
            className="focus-visible:-outline-offset-2"
          >
            <MessageScrollerContent className="gap-5 px-3 pt-2 pb-6 sm:px-8 lg:px-12">
              {entries.map((m, i) => {
                const id = ("author" in m ? "note-" : "") + m.id;
                const newDay =
                  !i ||
                  entries[i - 1].created_at.slice(0, 10) !==
                    m.created_at.slice(0, 10);
                return (
                  <MessageScrollerItem key={id} messageId={id}>
                    <div className="mx-auto max-w-reading">
                      {newDay && (
                        <div className="mb-4 flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                          <time dateTime={m.created_at.slice(0, 10)}>
                            {dateLabel.format(new Date(m.created_at))}
                          </time>
                        </div>
                      )}
                      {"author" in m ? (
                        <NoteEntry note={m} />
                      ) : (
                        <ChatEntry message={m} />
                      )}
                    </div>
                  </MessageScrollerItem>
                );
              })}
              {suggestion && (
                <MessageScrollerItem
                  key={suggestion.id}
                  messageId={suggestion.id}
                >
                  <ReplySuggestion
                    attachDraft={attachDraft}
                    draft={suggestion}
                    editor={editor}
                    enabled={canSend}
                    recipient={current.sender}
                  />
                </MessageScrollerItem>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton className="motion-reduce:transition-none" />
        </MessageScroller>
      </MessageScrollerProvider>
    </>
  );
});

export function Composer({
  internal,
  draft,
  onDraft,
  send,
  busy,
  enabled,
  demo,
  note,
}: {
  internal: NoteEditor;
  draft: string;
  onDraft: (value: string) => void;
  send: () => void;
  busy: boolean;
  enabled: boolean;
  demo: boolean;
  note: string;
}) {
  const [privateMode, setPrivateMode] = useState(false);
  const [saving, save] = useTransition();
  const [noteError, setNoteError] = useState(false);
  const pending = busy || saving;
  const canSubmit = privateMode
    ? Boolean(internal.body.trim())
    : enabled && Boolean(draft.trim());
  const replyLabel = demo ? "Simulate reply" : "Send reply";
  const submitLabel = privateMode ? "Add note" : replyLabel;
  const status = demo ? "Demo only · nothing will be sent" : note;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSubmit) return;
    if (!privateMode) {
      send();
      return;
    }
    save(async () => {
      setNoteError(false);
      try {
        await internal.save();
      } catch {
        setNoteError(true);
      }
    });
  }

  const input = "col-start-1 row-start-1 min-h-12 px-1 py-1";
  const mode =
    "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground hover:text-foreground pointer-coarse:h-9";

  return (
    <div
      data-composer=""
      className="shrink-0 px-3 pb-3 sm:px-8 sm:pb-6 lg:px-12"
    >
      <form
        onSubmit={submit}
        className={cn(
          "mx-auto flex max-h-[55dvh] max-w-reading flex-col gap-2 overflow-y-auto rounded-xl border p-2.5 motion-safe:transition-colors",
          privateMode
            ? "border-warning/30 bg-warning/5 focus-within:border-warning"
            : "border-input bg-elevated focus-within:border-ring",
        )}
      >
        {/* Both drafts size one grid row so toggling modes never resizes the composer. */}
        <div className="grid shrink-0 grid-cols-1">
          <Textarea
            className={cn(input, privateMode && "invisible")}
            aria-label="Reply"
            disabled={pending || privateMode}
            placeholder={enabled ? "Write a reply…" : "Replies are unavailable"}
            value={draft}
            maxLength={30000}
            onChange={(event) => onDraft(event.target.value)}
          />
          <Textarea
            className={cn(input, !privateMode && "invisible")}
            aria-label="Note text"
            disabled={pending || !privateMode}
            placeholder="Write a private note for your team…"
            value={internal.body}
            maxLength={10000}
            onChange={(event) => internal.setBody(event.target.value)}
          />
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Compose"
            className="flex items-center gap-0.5"
          >
            <button
              type="button"
              aria-pressed={!privateMode}
              className={cn(
                mode,
                "aria-pressed:bg-selected aria-pressed:text-foreground",
              )}
              onClick={() => setPrivateMode(false)}
            >
              <Reply size={13} /> Reply
            </button>
            <button
              type="button"
              aria-pressed={privateMode}
              title="Only visible to your team"
              className={cn(
                mode,
                "aria-pressed:bg-warning/10 aria-pressed:text-warning",
              )}
              onClick={() => setPrivateMode(true)}
            >
              <Lock size={13} /> Internal note
            </button>
          </div>
          <Button
            type="submit"
            size="icon"
            title={submitLabel}
            aria-label={submitLabel}
            disabled={pending || !canSubmit}
          >
            {pending ? (
              <LoaderCircle className="motion-safe:animate-spin" />
            ) : (
              <ArrowUp />
            )}
          </Button>
        </div>
        <span
          role="status"
          className="text-xs text-muted-foreground empty:hidden"
        >
          {noteError ? "Couldn’t save note. Try again." : status}
        </span>
      </form>
    </div>
  );
}

export function EmptyConversation({
  filtering,
  allSettled,
  query,
  automatic,
  connected,
}: {
  filtering: boolean;
  allSettled: boolean;
  query: string;
  automatic: boolean;
  connected: boolean;
}) {
  const Icon = allSettled
    ? Check
    : query || filtering
      ? SearchX
      : connected || automatic
        ? Mail
        : LockKeyhole;
  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-2 p-6 text-center">
      <Icon size={22} className="mb-2 text-muted-foreground" />
      <h2 className="text-base font-heading">
        {allSettled
          ? "All conversations settled"
          : query || filtering
            ? "No matching conversations"
            : connected || automatic
              ? "Your inbox is clear"
              : "Inbox unavailable"}
      </h2>
      <p className="text-ui text-muted-foreground">
        {allSettled
          ? "Open Settled to review or reopen a conversation."
          : filtering
            ? "Try changing or clearing your filters."
            : query
              ? "Try another sender, subject or phrase."
              : automatic
                ? "New messages will appear here."
                : connected
                  ? "Sync mail to check for new conversations."
                  : "Ask your workspace administrator to connect this inbox."}
      </p>
    </div>
  );
}
