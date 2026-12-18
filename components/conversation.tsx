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
        Delivery unconfirmed · check Resend before resending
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
  current,
  thread,
}: {
  current: Message;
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
              {[...thread].reverse().map((m) => {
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
                            className={cn("flex-wrap gap-2", own && "self-end")}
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
  recipient,
  draft,
  onDraft,
  send,
  busy,
  enabled,
  demo,
  note,
}: {
  recipient: string;
  draft: string;
  onDraft: (value: string) => void;
  send: () => void;
  busy: boolean;
  enabled: boolean;
  demo: boolean;
  note: string;
}) {
  return (
    <div className="shrink-0 px-3 pb-3 sm:px-8 sm:pb-6 lg:px-12">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (enabled && draft.trim() && !busy) send();
        }}
        className="mx-auto flex max-w-reading flex-col gap-3 rounded-xl border border-input bg-elevated p-3 focus-within:border-ring motion-safe:transition-colors sm:p-4"
      >
        <div className="flex items-center gap-2 text-ui text-muted-foreground">
          <Reply size={15} aria-hidden />
          <span className="shrink-0">Reply to</span>
          <span className="truncate text-body" title={recipient}>
            {recipient}
          </span>
        </div>
        <Textarea
          aria-label="Reply"
          disabled={busy}
          placeholder={
            enabled ? "Write a reply…" : "Read only · sending is not configured"
          }
          value={draft}
          maxLength={30000}
          onChange={(e) => onDraft(e.target.value)}
        />
        <div className="flex items-center justify-between gap-2">
          <span role="status" className="text-xs text-muted-foreground">
            {demo ? "Demo only · nothing will be sent" : note}
          </span>
          <Button type="submit" disabled={busy || !draft.trim() || !enabled}>
            {busy ? (
              <LoaderCircle className="motion-safe:animate-spin" />
            ) : (
              <Send />
            )}
            {demo ? "Simulate reply" : "Send reply"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function EmptyConversation({
  allSettled,
  query,
  bridge,
  connected,
}: {
  allSettled: boolean;
  query: string;
  bridge: boolean;
  connected: boolean;
}) {
  const Icon = allSettled
    ? Check
    : query
      ? SearchX
      : connected || bridge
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
            : connected || bridge
              ? "Your inbox is clear"
              : "Connect Resend"}
      </h2>
      <p className="text-ui text-muted-foreground">
        {allSettled
          ? "Open Settled to review or reopen a conversation."
          : query
            ? "Try another sender, subject or phrase."
            : bridge
              ? "New messages appear here automatically after the bridge forwards them."
              : connected
                ? "Sync mail to check for new conversations."
                : "Configure a receiving address and API key in your deployment to start syncing mail."}
      </p>
    </div>
  );
}
