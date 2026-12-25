"use client";

import {
  PanelLeftClose,
  PanelLeftOpen,
  BookOpen,
  Settings,
  LogOut,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  startTransition,
  useCallback,
  useOptimistic,
  useMemo,
  useState,
  useTransition,
  useEffect,
  useRef,
} from "react";

import { sync } from "@/app/actions/channel-actions";
import {
  cancelAutoSettlement,
  addNote,
  reply,
} from "@/app/actions/inbox-actions";
import { DraftPanel } from "@/components/agent/draft-panel";
import { DraftActivity } from "@/components/conversation/draft-activity";
import type { AttachDraft } from "@/components/conversation/reply-draft";
import { scheduledMessage } from "@/components/conversation/settlement-timer";
import { ThreadDecisions } from "@/components/conversation/thread-decisions";
import { MailList } from "@/components/inbox/mail-list";
import { Brand, ThemeToggle } from "@/components/workspace/controls";
import { ResizeHandle } from "@/components/workspace/resize-handle";
import { matchesFilters } from "@/lib/decisions/types";
import type { Catalog, InboxFilters } from "@/lib/decisions/types";
import type { DraftProgress } from "@/lib/drafts/progress";
import type { ReplyDraft } from "@/lib/drafts/store";
import type { Message } from "@/lib/inbox/mail";
import { displayAddress } from "@/lib/inbox/mail";
import type { InboxClient, Search } from "@/lib/inbox/queries";
import { samples } from "@/lib/inbox/samples";
import type { SettlementChange } from "@/lib/inbox/threads";
import {
  mailboxOf,
  groupThreads,
  searchThreads,
  optimisticSettlement,
  prependOnce,
} from "@/lib/inbox/threads";
import type { InternalNote } from "@letterdesk/database/schema";
import { Avatar, initials } from "@letterdesk/ui/components/avatar";
import { Badge } from "@letterdesk/ui/components/badge";
import { Button } from "@letterdesk/ui/components/button";
import { IconButton } from "@letterdesk/ui/components/icon-button";
import { cn } from "@letterdesk/ui/lib/utils";

import { ThreadEditor } from "../conversation/editor";
import { EmptyConversation } from "../conversation/empty";
import { History } from "../conversation/history";
import { ConversationBar } from "../conversation/toolbar";
import { Welcome } from "../workspace/welcome";
import { ThreadHistory } from "./thread-history";
import { useInboxPolling } from "./use-polling";
import { useInboxSocket } from "./use-socket";

function contactLabel(message: Message) {
  if (message.status === "received") {
    return message.senderLabel ?? displayAddress(message.sender);
  }

  return message.recipientLabel ?? displayAddress(message.recipient);
}

function useInstagramExpiry(received?: string) {
  const [expired, setExpired] = useState<string>();

  useEffect(() => {
    if (!received) {
      return;
    }

    const remaining = Date.parse(received) + 86_400_000 - Date.now();
    const timer = setTimeout(
      () => setExpired(received),
      Math.max(0, remaining),
    );

    return () => clearTimeout(timer);
  }, [received]);

  return !!received && expired === received;
}

export function Gate({ person }: { person?: { name: string; email: string } }) {
  const [demo, setDemo] = useState(false);
  if (demo) {
    return (
      <Desk
        demo
        messages={samples}
        connected={false}
        webhook={false}
        exit={() => setDemo(false)}
      />
    );
  }

  return <Welcome person={person} demo={() => setDemo(true)} />;
}

const emptyThread: Array<Message> = [];
const emptyNotes: Array<InternalNote> = [];
const emptyIds: Array<string> = [];

type SettlementMode =
  | { demo: true; settle?: never }
  | { demo?: false; settle: (change: SettlementChange) => Promise<boolean> };

export function Desk({
  decisions,
  messages,
  mailbox,
  channelNames,
  instagram,
  names,
  account,
  connected,
  suggestions = [],
  progress = [],
  notes = emptyNotes,
  client,
  more,
  openCount,
  closedCount,
  onSearch,
  searching,
  realtime = false,
  retryRevision = false,
  onRevision,
  settle,
  settledIds = emptyIds,
  revision,
  bridge = false,
  webhook,
  servers = [],
  demo,
  exit,
}: {
  decisions?: Catalog;
  messages: Array<Message>;
  mailbox?: string;
  channelNames?: { resend?: string | null; instagram?: string | null };
  instagram?: string;
  names?: Record<string, string>;
  account?: { name: string; email: string };
  connected: boolean;
  suggestions?: Array<ReplyDraft>;
  progress?: Array<DraftProgress>;
  notes?: Array<InternalNote>;
  client?: InboxClient;
  more?: React.ReactNode;
  openCount?: number;
  closedCount?: number;
  onSearch?: (next: Search) => void;
  searching?: boolean;
  realtime?: boolean;
  retryRevision?: boolean;
  onRevision?: () => void;
  settledIds?: Array<string>;
  revision?: string;
  bridge?: boolean;
  webhook: boolean;
  servers?: Array<{ id: string; name: string; status?: string }>;
  exit?: () => void;
} & SettlementMode) {
  const router = useRouter();
  const [selected, select] = useState<string>();
  const [query, search] = useState("");
  const [note, notify] = useState("");
  const [busy, run] = useTransition();
  const [local, setLocal] = useState<Array<Message>>([]);
  const [demoNotes, setDemoNotes] = useState<Array<InternalNote>>([]);

  const [demoSettled, setDemoSettled] = useState<Array<string>>([]);
  const [expanded, setExpanded] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(true);
  const settledBase = demo ? demoSettled : settledIds;
  const base = useMemo(
    () => ({ settled: new Set(settledBase), pending: new Set<string>() }),
    [settledBase],
  );

  const [{ settled, pending }, previewSettlement] = useOptimistic(
    base,
    optimisticSettlement,
  );

  const [visibleMail, previewReply] = useOptimistic(
    messages,
    prependOnce<Message>,
  );

  const [visibleNotes, previewNote] = useOptimistic(
    demo ? demoNotes : notes,
    prependOnce<InternalNote>,
  );

  const groups = useMemo(
    () => groupThreads(demo ? [...local, ...messages] : visibleMail),
    [demo, local, messages, visibleMail],
  );

  const agentRef = useRef<AttachDraft>(null);

  const [agent, setAgent] = useState(false);
  const [collapsed, collapse] = useState(false);
  const [filters, setFilters] = useState<InboxFilters>({});
  const channels = useMemo(
    () =>
      Array.from(
        new Set([
          ...(instagram ? [instagram] : []),
          ...(mailbox ? [mailbox] : []),
          ...groups.map((ms) => mailboxOf(ms[0])),
        ]),
      ),
    [groups, mailbox, instagram],
  );

  useEffect(() => {
    if (!onSearch) {
      return;
    }

    const timer = setTimeout(
      () => {
        const status =
          filters.status === "open" || filters.status === "settled"
            ? filters.status
            : undefined;

        onSearch({
          query: query.slice(0, 512),
          filters: { ...filters, status },
        });
      },
      query ? 180 : 0,
    );

    return () => clearTimeout(timer);
  }, [onSearch, query, filters]);

  const filtering = Object.values(filters).some(Boolean);
  const matched = useMemo(() => {
    const results = client ? groups : searchThreads(groups, query);
    if (!filtering) {
      return results;
    }

    return results.filter(([latest]) =>
      matchesFilters(
        filters,
        mailboxOf(latest),
        settled.has(latest.thread),
        decisions?.records[latest.thread]?.data,
      ),
    );
  }, [client, groups, query, filtering, filters, settled, decisions]);

  const { activeThreads, closed } = useMemo(() => {
    const activeThreads: Array<Array<Message>> = [];
    const closed: Array<Array<Message>> = [];
    if (filters.status === "settled") {
      return { activeThreads: matched, closed };
    }

    for (const ms of matched) {
      (settled.has(ms[0].thread) ? closed : activeThreads).push(ms);
    }

    return { activeThreads, closed };
  }, [matched, settled, filters.status]);

  const showClosed = query ? searchExpanded && closed.length > 0 : expanded;
  const threads = showClosed ? [...activeThreads, ...closed] : activeThreads;
  const thread =
    threads.find((ms) => ms[0].thread === selected) ??
    threads[0] ??
    emptyThread;

  const current = thread.find((m) => m.status === "received");
  const channel = current?.recipient.startsWith("instagram:")
    ? "instagram"
    : "resend";

  const windowClosed = useInstagramExpiry(
    current?.recipient === instagram ? current?.created_at : undefined,
  );

  const canReply =
    !!current &&
    !windowClosed &&
    connected &&
    (current.recipient === mailbox || current.recipient === instagram);

  const threadId = current?.thread;
  const attachDraft = useCallback<AttachDraft>(
    (draft, show) => {
      if (show) {
        setAgent(true);
        select(threadId);
      }

      agentRef.current?.(draft, show);
    },
    [threadId],
  );

  const scheduled = useMemo(() => scheduledMessage(thread), [thread]);
  const [cancelling, cancelTransition] = useTransition();
  const suggestion = suggestions.find((d) => d.source === current?.id);
  const activity = progress.find((run) => run.source === current?.id);
  const showActivity =
    activity &&
    !suggestion &&
    !windowClosed &&
    (thread[0]?.status === "received" || thread[0]?.status === "failed");

  const threadNotes = useMemo(
    () => visibleNotes.filter((n) => n.thread === current?.thread),
    [visibleNotes, current?.thread],
  );

  const pendingMail = useMemo(
    () => messages.find((m) => m.status === "pending"),
    [messages],
  );

  const hasCountdown = useMemo(() => !!scheduledMessage(messages), [messages]);
  const importing = note.startsWith("Importing");
  const [expired, setExpired] = useState<string>();
  const [slowed, setSlowed] = useState<string>();
  const pendingId = pendingMail?.id;
  const created = pendingMail?.created_at;
  const waiting = importing || (pendingId !== expired && !!pendingId);
  const inboxVisible = usePathname() === "/";
  const live = useInboxSocket(
    realtime && inboxVisible && !demo,
    revision,
    onRevision,
  );

  const offline = useInboxPolling(
    (!live || retryRevision) &&
      inboxVisible &&
      !demo &&
      (connected || waiting || realtime || showActivity)
      ? revision
      : undefined,
    hasCountdown || importing || (waiting && pendingId !== slowed),
    onRevision,
  );

  useEffect(() => {
    if (!pendingId || !created) {
      return;
    }

    const remaining = Date.parse(created) + 120_000 - Date.now();
    const expire = setTimeout(
      () => setExpired(pendingId),
      Math.max(0, remaining),
    );

    const slow = setTimeout(() => setSlowed(pendingId), 30_000);

    return () => {
      clearTimeout(expire);
      clearTimeout(slow);
    };
  }, [pendingId, created]);

  useEffect(() => {
    if (!importing) {
      return;
    }

    const end = setTimeout(
      () => notify((prev) => (prev.startsWith("Importing") ? "" : prev)),
      30_000,
    );

    return () => clearTimeout(end);
  }, [importing]);

  function refresh() {
    router.refresh();
    notify("");
  }

  const navigation = useRef(0);

  function changeState(ms: Array<Message>) {
    const id = ms[0].thread;
    if (pending.has(id)) {
      return;
    }

    const closing = !settled.has(id);
    const moving = closing && current?.thread === id;
    const turn = ++navigation.current;
    if (moving) {
      const index = activeThreads.indexOf(ms);
      const next = activeThreads[index + 1] ?? activeThreads[index - 1];
      select(
        window.matchMedia("(max-width: 47.99rem)").matches
          ? undefined
          : next?.[0].thread,
      );
    } else if (current?.thread === id) {
      select(id);
    }

    notify("");
    if (demo) {
      setDemoSettled((prev) =>
        closing ? [...prev, id] : prev.filter((x) => x !== id),
      );

      return;
    }

    startTransition(async () => {
      previewSettlement({ thread: id, settled: closing });
      try {
        const ok = await settle({
          thread: id,
          settled: closing,
          digest: ms[0].digest,
          received: ms.flatMap((m) => (m.status === "received" ? [m.id] : [])),
        });

        if (ok) {
          return;
        }

        notify("New mail arrived. Review the conversation before settling.");
      } catch {
        notify("Could not update the conversation. Try again.");
      }

      // Never pull an agent out of a different conversation on a late failure.
      if (moving && turn === navigation.current) {
        select(id);
      }
    });
  }

  const returnTo = useRef<string | null>(null);

  function open(id: string) {
    navigation.current++;
    select(id);
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 47.99rem)").matches) {
        document.getElementById("subject")?.focus({ preventScroll: true });
      }
    });
  }

  function back() {
    setAgent(false);
    navigation.current++;
    returnTo.current = current?.thread ?? "";
    select(undefined);
  }

  useEffect(() => {
    if (selected || returnTo.current === null) {
      return;
    }

    const row = document.getElementById("thread-" + returnTo.current);
    returnTo.current = null;
    (row ?? document.getElementById("mail-search"))?.focus();
  }, [selected]);

  const status = note || (offline ? "Can’t refresh the inbox. Retrying…" : "");

  return (
    <main className="flex h-dvh overflow-hidden bg-background max-md:flex-col">
      <aside
        data-collapsed={collapsed}
        data-agent={agent && !!current}
        className={cn(
          "mail-pane relative w-full shrink-0 flex-col max-md:h-full max-md:!w-full md:max-w-[var(--pane-max,33vw)] md:flex md:w-mailbox md:border-r",
          selected && current ? "hidden" : "flex",
        )}
      >
        <ResizeHandle side="left" onCollapsedChange={collapse} />
        <header className="flex min-h-toolbar shrink-0 items-center justify-between gap-1 border-b px-3 md:pl-4">
          <Brand />
          <div className="flex items-center gap-2">
            {demo && <Badge>Demo</Badge>}
            <IconButton
              className="hidden md:inline-flex"
              label="Close sidebar"
              icon={PanelLeftClose}
              onClick={() => collapse(true)}
            />
          </div>
        </header>
        <MailList
          decisions={decisions}
          query={query}
          search={(value) => {
            navigation.current++;
            search(value);
            setSearchExpanded(true);
          }}
          count={
            filters.status === "settled"
              ? (closedCount ?? activeThreads.length)
              : (openCount ?? activeThreads.length)
          }
          settledCount={closedCount}
          more={more}
          channels={channels}
          names={names}
          filters={filters}
          demo={!!demo}
          filter={(value) => {
            navigation.current++;
            setFilters(value);
            select(undefined);
          }}
          threads={activeThreads}
          closed={closed}
          expanded={showClosed}
          setExpanded={(value) => {
            if (query) {
              setSearchExpanded(value);
            } else {
              setExpanded(value);
            }

            if (!value && current && settled.has(current.thread)) {
              select(undefined);
            }
          }}
          changeState={changeState}
          pending={pending}
          active={current?.thread}
          select={open}
          status={searching ? "Searching…" : status}
          actions={
            <footer className="shrink-0">
              <div className="flex items-center gap-1 px-3 py-2">
                <div className="mr-auto flex min-w-0 items-center">
                  {!demo && (
                    <Link
                      href="/settings/teams"
                      scroll={false}
                      aria-label="Settings"
                      title="Settings"
                      className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-selected hover:text-foreground"
                    >
                      <Settings size={16} />
                    </Link>
                  )}
                  <a
                    href="/docs"
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Documentation"
                    title="Documentation"
                    className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-selected hover:text-foreground"
                  >
                    <BookOpen size={16} />
                  </a>
                  <ThemeToggle />
                  {demo && (
                    <IconButton
                      label="Exit inbox"
                      icon={LogOut}
                      onClick={() => exit?.()}
                    />
                  )}
                </div>
                {!demo && (
                  <>
                    {connected && mailbox && !bridge && (
                      <Button
                        disabled={busy}
                        variant="outline"
                        onClick={() =>
                          run(async () => {
                            try {
                              const n = await sync();
                              notify(
                                n
                                  ? "Importing " + n + " messages…"
                                  : "Up to date",
                              );

                              router.refresh();
                            } catch {
                              notify("Couldn’t load new messages. Try again.");
                            }
                          })
                        }
                      >
                        Sync mail
                      </Button>
                    )}

                    <IconButton
                      label="Refresh"
                      icon={RefreshCw}
                      onClick={refresh}
                    />
                  </>
                )}
              </div>
              {account && (
                <div className="flex items-center gap-2.5 border-t px-4 py-3">
                  <Avatar tone="accent" className="size-8 border-0">
                    {initials(account.name)}
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div
                      className="truncate text-ui font-medium"
                      title={account.name}
                    >
                      {account.name}
                    </div>
                    <div
                      className="truncate text-xs text-muted-foreground"
                      title={account.email}
                    >
                      {account.email}
                    </div>
                  </div>
                  <IconButton
                    label="Log out"
                    icon={LogOut}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const res = await fetch("/api/auth/sign-out", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: "{}",
                        }).catch(() => null);

                        if (res?.ok) {
                          window.location.replace("/");
                        } else {
                          notify("Sign out failed. Try again.");
                        }
                      })
                    }
                  />
                </div>
              )}
            </footer>
          }
        />
      </aside>
      <section
        aria-label="Conversation"
        className={cn(
          "conversation-pane relative min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex",
          agent && "max-md:[&_[data-composer]]:hidden",
          selected && current ? "flex" : "hidden",
        )}
      >
        {current && (
          <ConversationBar
            key={current.thread}
            details={
              decisions && (
                <ThreadDecisions
                  catalog={decisions}
                  thread={current.thread}
                  refresh={onRevision}
                  settle={() => changeState(thread)}
                />
              )
            }
            agent={agent}
            toggleAgent={() => setAgent(!agent)}
            openSidebar={
              collapsed
                ? () => {
                    if (window.innerWidth < 1280) {
                      setAgent(false);
                    }

                    collapse(false);
                  }
                : undefined
            }
            settled={settled.has(current.thread)}
            changeState={() => changeState(thread)}
            busy={pending.has(current.thread) || cancelling}
            deadline={scheduled?.autoSettlement}
            cancel={() => {
              if (scheduled) {
                cancelTransition(async () => {
                  try {
                    if (
                      !(await cancelAutoSettlement(
                        scheduled.id,
                        scheduled.autoSettlement,
                      ))
                    ) {
                      notify("The conversation has already changed.");
                    }

                    onRevision?.();
                  } catch {
                    notify("Could not stop automatic settlement. Try again.");
                  }
                });
              }
            }}
            channel={channel}
            displayName={channelNames?.[channel]}
            contact={contactLabel(thread.at(-1) ?? current)}
            subject={current.subject || "(No subject)"}
            back={back}
          />
        )}
        <div className="conversation-content flex min-h-0 min-w-0 flex-1 flex-col">
          {current ? (
            client ? (
              <ThreadHistory
                key={current.thread}
                client={client}
                draftActivity={
                  showActivity && (
                    <DraftActivity
                      key={activity.started}
                      progress={activity}
                      openAgent={() => setAgent(true)}
                    />
                  )
                }
                names={names}
                editor={account?.name}
                suggestion={suggestion}
                attachDraft={attachDraft}
                canSend={canReply}
                thread={thread}
                current={current}
                notes={threadNotes}
              />
            ) : (
              <History
                key={current.thread}
                editor={account?.name}
                suggestion={suggestion}
                attachDraft={attachDraft}
                canSend={canReply}
                thread={thread}
                current={current}
                notes={threadNotes}
              />
            )
          ) : (
            <>
              {collapsed && (
                <IconButton
                  label="Open sidebar"
                  icon={PanelLeftOpen}
                  className="absolute top-2 left-2 hidden md:inline-flex"
                  onClick={() => collapse(false)}
                />
              )}
              <EmptyConversation
                allSettled={
                  groups.length > 0 &&
                  !filtering &&
                  !query &&
                  !activeThreads.length
                }
                filtering={filtering}
                query={query}
                automatic={bridge || webhook || !!instagram}
                connected={connected}
              />
            </>
          )}
          <ThreadEditor
            current={current}
            demo={!!demo}
            enabled={demo || canReply}
            note={
              windowClosed
                ? "Instagram’s 24-hour reply window has closed. You can reply again after the next incoming message."
                : note
            }
            editing={(id) => {
              navigation.current++;
              select(id);
            }}
            save={async (entry) => {
              if (demo) {
                setDemoNotes((prev) => [entry, ...prev]);
              } else {
                previewNote({ ...entry, author: "Saving…" });
                await addNote({
                  thread: entry.thread,
                  body: entry.body,
                  id: entry.id,
                });
              }
            }}
            submit={async (message) => {
              if (demo) {
                setLocal((prev) => [message, ...prev]);
              } else {
                previewReply(message);
                await reply(message.thread, message.body, message.id);
              }
            }}
            notify={notify}
          />
        </div>
      </section>
      {current && (
        <DraftPanel
          servers={servers}
          ref={agentRef}
          suggestion={suggestion}
          recipient={current.senderLabel ?? displayAddress(current.sender)}
          enabled={demo || canReply}
          sendReply={async (body, id, original) => {
            if (demo) {
              setLocal((prev) => [
                {
                  ...current,
                  id,
                  body,
                  sender: current.recipient,
                  recipient: current.sender,
                  created_at: new Date().toISOString(),
                  status: "sent",
                },
                ...prev,
              ]);
            } else {
              await reply(current.thread, body, id, current.id, original);
            }
          }}
          messageId={current.id}
          thread={current.thread}
          subject={current.subject}
          demo={!!demo}
          open={agent}
          desktopOnly={!selected}
          onOpenChange={setAgent}
        />
      )}
    </main>
  );
}
