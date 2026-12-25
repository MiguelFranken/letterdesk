import { useVirtualizer } from "@tanstack/react-virtual";
import { Mail, Check, TriangleAlert, LoaderCircle } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useState } from "react";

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
import { MessageTime } from "./message-time";
import type { AttachDraft } from "./reply-draft";
import { ReplySuggestion } from "./reply-draft";

function ChatEntry({
  message: m,
  showDate,
}: {
  message: Message;
  showDate: boolean;
}) {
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
            <MessageTime value={m.created_at} showDate={showDate} />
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

type Entry = Message | InternalNote;

function entryId(entry: Entry) {
  return "author" in entry ? "note-" + entry.id : entry.id;
}

const EntryBody = memo(function EntryBody({
  entry,
  showDate,
}: {
  entry: Entry;
  showDate: boolean;
}) {
  return (
    <div className="mx-auto max-w-reading">
      {"author" in entry ? (
        <NoteEntry note={entry} showDate={showDate} />
      ) : (
        <ChatEntry message={entry} showDate={showDate} />
      )}
    </div>
  );
});

function startsDay(entries: Array<Entry>, index: number) {
  return (
    index === 0 ||
    entries[index - 1].created_at.slice(0, 10) !==
      entries[index].created_at.slice(0, 10)
  );
}

const VirtualEntries = memo(function VirtualEntries({
  entries,
  viewport,
}: {
  entries: Array<Entry>;
  viewport: HTMLDivElement | null;
}) {
  const getItemKey = useCallback(
    (index: number) => entryId(entries[index]),
    [entries],
  );

  // Seed the last screen before the viewport ref is connected. The scroller
  // then owns pinning to the end, including composer and draft height changes.
  const estimatedHeight = 144;
  const gap = 20;
  const initialHeight = 900;
  // Only plain entry props cross the memo boundary. Keep the mutable list local.
  // oxlint-disable-next-line react/incompatible-library
  const list = useVirtualizer({
    count: entries.length,
    getScrollElement: () => viewport,
    initialRect: { width: 800, height: initialHeight },
    initialOffset: Math.max(
      0,
      entries.length * (estimatedHeight + gap) - initialHeight,
    ),
    getItemKey,
    estimateSize: () => estimatedHeight,
    gap,
    overscan: 6,
    directDomUpdates: true,
  });

  return (
    <div ref={list.containerRef} className="relative shrink-0">
      {list.getVirtualItems().map(({ key, index }) => (
        <div
          key={key}
          ref={list.measureElement}
          data-index={index}
          className="absolute inset-x-0 top-0"
        >
          <EntryBody
            entry={entries[index]}
            showDate={startsDay(entries, index)}
          />
        </div>
      ))}
    </div>
  );
});

export const History = memo(function History({
  earlier,
  draftActivity,
  attachDraft,
  suggestion,
  editor,
  canSend,
  notes,
  current,
  thread,
}: {
  earlier?: React.ReactNode;
  draftActivity?: React.ReactNode;
  editor?: string;
  attachDraft: AttachDraft;
  suggestion?: ReplyDraft;
  canSend: boolean;
  current: Message;
  notes: Array<InternalNote>;
  thread: Array<Message>;
}) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const entries = useMemo(() => {
    const ordered: Array<Entry> = thread.slice().reverse();
    if (notes.length) {
      ordered.push(...notes);
      ordered.sort((a, b) => a.created_at.localeCompare(b.created_at));
    }

    return ordered;
  }, [thread, notes]);

  return (
    <MessageScrollerProvider
      key={current.thread}
      defaultScrollPosition="end"
      autoScroll
    >
      <MessageScroller className="flex-1">
        <MessageScrollerViewport
          ref={setViewport}
          aria-label="Message history"
          role="region"
          tabIndex={0}
          className="history-viewport focus-visible:-outline-offset-2"
        >
          <MessageScrollerContent className="composer-log gap-5 px-3 pt-5 pb-6 sm:px-8 lg:px-12">
            {earlier}
            {entries.length > 60 ? (
              <VirtualEntries entries={entries} viewport={viewport} />
            ) : (
              entries.map((entry, index) => (
                <MessageScrollerItem
                  key={entryId(entry)}
                  messageId={entryId(entry)}
                >
                  <EntryBody
                    entry={entry}
                    showDate={startsDay(entries, index)}
                  />
                </MessageScrollerItem>
              ))
            )}
            {draftActivity && (
              <MessageScrollerItem messageId={"activity-" + current.id}>
                {draftActivity}
              </MessageScrollerItem>
            )}
            {/* Keep the draft mounted even when its editor scrolls out of view. */}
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
                />
              </MessageScrollerItem>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton className="rounded-full bg-elevated/70 backdrop-blur-md hover:enabled:bg-selected/80 data-[direction=end]:bottom-[calc(var(--composer-height,0px)+1rem)] data-[direction=start]:top-[calc(var(--history-top,0px)+1rem)] motion-reduce:transition-none" />
      </MessageScroller>
    </MessageScrollerProvider>
  );
});
