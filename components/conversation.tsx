import { useState } from "react";
import type { InternalNote } from "@/db/schema";
import { NoteEntry, NoteForm, type NoteEditor } from "./internal-note";
import {
  Message as ChatMessage,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerItem,
  MessageScrollerButton,
} from "@/components/ui/message-scroller";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { cn } from "@/lib/utils";
import {
  RotateCcw,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Check,
  Clock3,
  TriangleAlert,
  Mail,
  Reply,
  Send,
  LockKeyhole,
  Lock,
  SearchX,
  LoaderCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, Timestamp, Tool } from "./workspace";
import type { Message } from "@/lib/mail";

export function ConversationBar({
  settled,
  changeState,
  busy,
  position,
  total,
  move,
  back,
}: {
  settled: boolean;
  changeState: () => void;
  busy: boolean;
  position: number;
  total: number;
  move: (step: number) => void;
  back: () => void;
}) {
  return (
    <header className="flex min-h-toolbar shrink-0 items-center gap-2 border-b px-2 md:pl-5 md:pr-3">
      <Tool
        label="Back"
        icon={ArrowLeft}
        onClick={back}
        className="md:hidden"
      />
      <Mail
        aria-hidden
        size={16}
        className="hidden text-muted-foreground md:block"
      />
      <span className="hidden font-medium text-body lg:inline">
        Conversation
      </span>
      <Button variant="ghost" onClick={changeState} disabled={busy}>
        {settled ? <RotateCcw /> : <Check />}
        {settled ? "Reopen" : "Settle"}
      </Button>
      <span className="ml-auto mr-1 font-mono text-xs text-muted-foreground">
        {position + 1} / {total}
      </span>
      <div className="flex">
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
    </header>
  );
}

function Delivery({ status }: { status: Message["status"] }) {
  if (status === "received") return null;
  if (status === "failed")
    return (
      <Badge variant="destructive">
        <TriangleAlert />
        Delivery unconfirmed · check before sending again
      </Badge>
    );
  return status === "sent" ? (
    <Badge variant="success">
      <Check />
      Sent
    </Badge>
  ) : (
    <Badge variant="pending">
      <Clock3 />
      Pending
    </Badge>
  );
}

export function History({
  notes,
  current,
  thread,
}: {
  current: Message;
  notes: InternalNote[];
  thread: Message[];
}) {
  return (
    <>
      <div className="shrink-0 px-5 pt-4 pb-2 sm:px-8 lg:px-12">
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
            <MessageScrollerContent className="px-3 py-5 sm:px-8 lg:px-12">
              {[...thread.slice().reverse(), ...notes]
                .sort(
                  (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
                )
                .map((m) => {
                  if ("author" in m)
                    return (
                      <MessageScrollerItem
                        key={"note-" + m.id}
                        messageId={"note-" + m.id}
                      >
                        <NoteEntry note={m} />
                      </MessageScrollerItem>
                    );
                  const own = m.status !== "received";
                  const align = own ? "end" : "start";
                  return (
                    <MessageScrollerItem key={m.id} messageId={m.id}>
                      <article className="mx-auto max-w-reading">
                        <ChatMessage align={align}>
                          <div className="hidden sm:block">
                            <Avatar email={m.sender} own={own} />
                          </div>
                          <MessageContent className="gap-1.5">
                            <MessageHeader
                              className={cn(
                                "gap-1.5 text-body wrap-anywhere",
                                own && "self-end text-right",
                              )}
                            >
                              <span>
                                {own ? "You · " : ""}
                                {m.sender}
                              </span>
                              <span className="sr-only">To {m.recipient}</span>
                            </MessageHeader>
                            <Bubble
                              align={align}
                              variant={own ? "outgoing" : "muted"}
                              className="max-w-[90%] sm:max-w-[80%]"
                            >
                              <BubbleContent
                                className={cn(
                                  "border-border px-4 py-3 text-reading leading-relaxed whitespace-pre-wrap text-body wrap-anywhere",
                                  own ? "rounded-tr-sm" : "rounded-tl-sm",
                                )}
                              >
                                {m.body}
                              </BubbleContent>
                            </Bubble>
                            <MessageFooter
                              className={cn(
                                "flex-wrap gap-2",
                                own && "self-end",
                              )}
                            >
                              <Timestamp value={m.created_at} extended />
                              <Delivery status={m.status} />
                            </MessageFooter>
                          </MessageContent>
                        </ChatMessage>
                      </article>
                    </MessageScrollerItem>
                  );
                })}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton className="motion-reduce:transition-none" />
        </MessageScroller>
      </MessageScrollerProvider>
    </>
  );
}

export function Composer({
  internal,
  recipient,
  draft,
  onDraft,
  send,
  busy,
  enabled,
  demo,
  note,
}: {
  internal: NoteEditor;
  recipient: string;
  draft: string;
  onDraft: (value: string) => void;
  send: () => void;
  busy: boolean;
  enabled: boolean;
  demo: boolean;
  note: string;
}) {
  const [privateMode, setPrivateMode] = useState(false);
  return (
    <div className="shrink-0 px-3 pb-3 sm:px-8 sm:pb-6 lg:px-12">
      <div
        className={cn(
          "mx-auto flex max-h-[55dvh] max-w-reading flex-col gap-3 overflow-y-auto rounded-xl border p-3 motion-safe:transition-colors sm:p-4",
          privateMode
            ? "border-warning/30 bg-warning/5 focus-within:border-warning"
            : "border-input bg-elevated focus-within:border-ring",
        )}
      >
        <div
          role="group"
          aria-label="Compose"
          className="flex items-center gap-1"
        >
          <Button
            type="button"
            aria-pressed={!privateMode}
            variant="ghost"
            className="px-2 aria-pressed:bg-selected aria-pressed:text-foreground"
            onClick={() => setPrivateMode(false)}
          >
            <Reply />
            Reply
          </Button>
          <Button
            type="button"
            aria-pressed={privateMode}
            variant="ghost"
            className="px-2 aria-pressed:bg-warning/10 aria-pressed:text-warning"
            onClick={() => setPrivateMode(true)}
          >
            <Lock />
            Internal note
          </Button>
        </div>
        {privateMode ? (
          <NoteForm editor={internal} busy={busy} />
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (enabled && draft.trim() && !busy) send();
            }}
          >
            <div className="flex items-center gap-2 text-ui text-muted-foreground">
              <span className="shrink-0">To</span>
              <span className="truncate text-body" title={recipient}>
                {recipient}
              </span>
            </div>
            <Textarea
              aria-label="Reply"
              disabled={busy}
              placeholder={
                enabled ? "Write a reply…" : "Replies are unavailable"
              }
              value={draft}
              maxLength={30000}
              onChange={(e) => onDraft(e.target.value)}
            />
            <div className="flex items-center justify-between gap-2">
              <span role="status" className="text-xs text-muted-foreground">
                {demo ? "Demo only · nothing will be sent" : note}
              </span>
              <Button
                type="submit"
                disabled={busy || !draft.trim() || !enabled}
              >
                {busy ? (
                  <LoaderCircle className="motion-safe:animate-spin" />
                ) : (
                  <Send />
                )}
                {demo ? "Simulate reply" : "Send reply"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function EmptyConversation({
  allSettled,
  query,
  automatic,
  connected,
}: {
  allSettled: boolean;
  query: string;
  automatic: boolean;
  connected: boolean;
}) {
  const Icon = allSettled
    ? Check
    : query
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
          : query
            ? "No matching conversations"
            : connected || automatic
              ? "Your inbox is clear"
              : "Inbox unavailable"}
      </h2>
      <p className="text-ui text-muted-foreground">
        {allSettled
          ? "Open Settled to review or reopen a conversation."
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
