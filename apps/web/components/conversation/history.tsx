import { Mail, Check, TriangleAlert, LoaderCircle } from "lucide-react";
import { memo, useEffect, useState } from "react";

import { ProfileAvatar } from "@/components/inbox/profile-avatar";
import type { ReplyDraft } from "@/lib/drafts/store";
import type { Message } from "@/lib/inbox/mail";
import { displayAddress } from "@/lib/inbox/mail";
import type { InternalNote } from "@letterdesk/database/schema";
import { Avatar } from "@letterdesk/ui/components/avatar";
import { Badge } from "@letterdesk/ui/components/badge";
import { cn } from "@letterdesk/ui/lib/utils";
import {
  Bubble,
  BubbleContent,
} from "@letterdesk/ui/patterns/conversation/bubble";
import {
  Message as ChatMessage,
  MessageContent,
  MessageHeader,
} from "@letterdesk/ui/patterns/conversation/message";
import {
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerItem,
  MessageScrollerButton,
} from "@letterdesk/ui/patterns/conversation/message-scroller";

import { NoteEntry } from "./internal-note";
import type { AttachDraft } from "./reply-draft";
import { ReplySuggestion } from "./reply-draft";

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
    if (m.status !== "sent" || !recent) {
      return;
    }

    const timer = setTimeout(() => setRecent(false), 1800);

    return () => clearTimeout(timer);
  }, [m.status, recent]);

  const own = m.status !== "received";
  const sender = m.senderLabel ?? displayAddress(m.sender);
  const recipient = m.recipientLabel ?? displayAddress(m.recipient);
  const align = own ? "end" : "start";
  const date = new Date(m.created_at);

  return (
    <article>
      <ChatMessage align={align} className="items-start gap-2.5">
        <Avatar tone={own ? "accent" : "neutral"}>
          {own ? (
            <Mail aria-hidden size={14} />
          ) : (
            <ProfileAvatar label={sender} picture={m.senderPicture} />
          )}
        </Avatar>
        <MessageContent
          className={cn("gap-1", own ? "items-end" : "items-start")}
        >
          <MessageHeader
            className={cn("h-7 gap-2 px-0", own && "flex-row-reverse")}
          >
            <span
              className="truncate text-ui font-heading text-body"
              title={sender}
            >
              {own ? "You" : sender}
            </span>
            <span className="sr-only">
              From {sender} to {recipient}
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
  attachDraft: AttachDraft;
  suggestion?: ReplyDraft;
  canSend: boolean;
  current: Message;
  notes: Array<InternalNote>;
  thread: Array<Message>;
}) {
  const contact = current.senderLabel ?? displayAddress(current.sender);
  const title = current.sender.startsWith("instagram:")
    ? contact
    : current.subject;

  const entries: Array<Message | InternalNote> = thread.slice().reverse();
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
          title={title}
          className="mx-auto line-clamp-2 max-w-reading text-lg leading-tight font-heading tracking-tight wrap-anywhere md:text-xl"
        >
          {title || "(No subject)"}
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
                    recipient={contact}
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
