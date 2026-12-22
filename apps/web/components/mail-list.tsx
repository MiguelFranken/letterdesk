import { DecisionBadges } from "./thread-decisions";
import type { Catalog } from "@/lib/decisions/types";
import { memo, useEffect, useRef } from "react";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@letterdesk/ui/components/collapsible";
import { cn } from "@letterdesk/ui/lib/utils";
import {
  Check,
  ChevronRight,
  RotateCcw,
  Inbox,
  Search,
  SearchX,
} from "lucide-react";
import { ChannelPicker } from "./channel-picker";

import { scheduledMessage, SettlementTimer } from "./settlement-timer";
import { Timestamp } from "./workspace";
import type { Message } from "@/lib/mail";

export function MailList({
  decisions,
  decisionFilter,
  query,
  search,
  count,
  threads,
  closed,
  expanded,
  setExpanded,
  changeState,
  pending,
  active,
  select,
  actions,
  channels,
  channel,
  filter,
  demo,
  status,
}: {
  decisions?: Catalog;
  decisionFilter?: React.ReactNode;
  query: string;
  search: (value: string) => void;
  count: number;
  threads: Message[][];
  closed: Message[][];
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  changeState: (ms: Message[]) => void;
  pending: Set<string>;
  active?: string;
  select: (id: string) => void;
  channels: string[];
  channel: string;
  filter: (value: string) => void;
  demo: boolean;
  actions: React.ReactNode;
  status: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        !field.current?.getClientRects().length ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      event.preventDefault();
      field.current.focus();
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  function row(ms: Message[], done: boolean) {
    const latest = ms[0];
    const label = done ? "Reopen" : "Settle";
    const Icon = done ? RotateCcw : Check;
    return (
      <div key={latest.thread} className="group/row relative mb-0.5">
        <button
          type="button"
          id={"thread-" + latest.thread}
          aria-pressed={latest.thread === active}
          onClick={() => select(latest.thread)}
          className={cn(
            "flex w-full flex-col gap-1 rounded-lg px-3 text-left text-ui group-hover/row:bg-muted focus-visible:-outline-offset-2 aria-pressed:bg-selected motion-safe:transition-colors motion-safe:duration-150",
            done
              ? "py-2.5 text-muted-foreground pointer-coarse:py-3"
              : "py-2.5",
          )}
        >
          <ThreadPreview ms={ms} done={done} />
          {decisions && (
            <DecisionBadges catalog={decisions} thread={latest.thread} />
          )}
        </button>
        <button
          type="button"
          aria-label={label + " " + (latest.subject || "(No subject)")}
          disabled={pending.has(latest.thread)}
          onClick={() => changeState(ms)}
          className="absolute top-0 right-1 flex h-11 items-center gap-1 px-2 text-ui font-medium text-muted-foreground opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 hover:text-foreground focus-visible:opacity-100 pointer-coarse:opacity-100 motion-safe:transition-opacity"
        >
          <Icon aria-hidden size={15} />
          {label}
        </button>
      </div>
    );
  }
  return (
    <>
      <div className="mb-2 flex shrink-0 items-center gap-1 border-b px-3 py-1.5">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-muted-foreground focus-within:bg-elevated focus-within:ring-1 focus-within:ring-input">
          <Search aria-hidden size={16} className="shrink-0" />
          <input
            type="search"
            id="mail-search"
            ref={field}
            aria-label="Search mail"
            aria-keyshortcuts="/"
            className="h-9 min-w-0 flex-1 text-base text-body outline-none placeholder:text-muted-foreground md:text-sm"
            placeholder="Search"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                search("");
                field.current?.blur();
              }
            }}
          />
          {!query && <kbd className="hidden text-xs md:inline">/</kbd>}
        </label>
        <ChannelPicker
          demo={demo}
          value={channel}
          channels={channels}
          onChange={filter}
        />
      </div>
      {decisionFilter}
      {channel && (
        <button
          type="button"
          className="mx-4 mb-2 flex items-center gap-2 rounded-md bg-identity/10 px-2 py-1.5 text-xs text-identity"
          aria-label={"Clear filter " + channel}
          onClick={() => filter("")}
        >
          <span className="truncate">{channel}</span>
          <span className="ml-auto">×</span>
        </button>
      )}
      <h1 className="sr-only">Inbox {count}</h1>
      <nav
        aria-label="Conversations"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1"
      >
        {threads.map((ms) => row(ms, false))}
        {!threads.length && (
          <div
            role="status"
            className="flex flex-col items-center gap-2 py-10 text-ui text-muted-foreground"
          >
            {closed.length ? (
              <Check size={20} />
            ) : query ? (
              <SearchX size={20} />
            ) : (
              <Inbox size={20} />
            )}
            {closed.length
              ? query
                ? "Matches in Settled"
                : "All caught up"
              : query
                ? "No matches"
                : "No conversations yet"}
          </div>
        )}
      </nav>
      <Collapsible
        open={expanded}
        onOpenChange={setExpanded}
        className="shrink-0 border-y"
      >
        <CollapsibleTrigger className="group flex h-11 w-full items-center gap-2 px-4 text-ui font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:-outline-offset-2">
          Settled<span className="ml-auto tabular-nums">{closed.length}</span>
          <ChevronRight
            aria-hidden
            size={15}
            className="group-aria-expanded:rotate-90 motion-safe:transition-transform"
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="max-h-[36dvh] overflow-y-auto overscroll-contain px-2">
          {expanded && closed.map((ms) => row(ms, true))}
          {!closed.length && (
            <p className="px-2 pb-4 text-ui text-muted-foreground">
              No settled conversations
            </p>
          )}
        </CollapsibleContent>
      </Collapsible>
      {actions}
      <p
        className="shrink-0 text-xs leading-5 text-muted-foreground not-empty:border-t not-empty:px-4 not-empty:py-3"
        role="status"
      >
        {status}
      </p>
    </>
  );
}

// Selection changes only affect the surrounding buttons.
const ThreadPreview = memo(function ThreadPreview({
  ms,
  done,
}: {
  ms: Message[];
  done: boolean;
}) {
  const latest = ms[0];
  const scheduled = scheduledMessage(ms);
  const sender = ms.find((m) => m.status === "received")?.sender;
  return (
    <>
      {" "}
      <span className="flex w-full items-center gap-2">
        <span className="grid size-4.5 shrink-0 place-items-center rounded bg-identity/10 text-xs font-medium text-identity uppercase">
          {sender?.[0]}
        </span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground group-focus-within/row:pr-20 group-hover/row:pr-20 pointer-coarse:pr-20">
          {done ? latest.subject || "(No subject)" : sender}
        </span>
        <span className="group-focus-within/row:hidden group-hover/row:hidden pointer-coarse:hidden">
          {!done && scheduled ? (
            <>
              Settle <SettlementTimer deadline={scheduled.autoSettlement} />
            </>
          ) : (
            <Timestamp value={latest.created_at} />
          )}
        </span>
      </span>
      {!done && (
        <>
          <span className="flex w-full items-center gap-2">
            <span className="truncate text-sm font-heading">
              {latest.subject || "(No subject)"}
            </span>
            {ms.length > 1 && (
              <span className="font-mono text-xs text-muted-foreground">
                {ms.length}
              </span>
            )}
          </span>
          <span className="w-full truncate text-xs leading-5 text-muted-foreground">
            {latest.body.slice(0, 200)}
          </span>
        </>
      )}
    </>
  );
});
