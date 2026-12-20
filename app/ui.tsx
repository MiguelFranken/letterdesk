"use client";
import { useInboxPolling } from "./use-inbox-polling";
import { useState, useTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Settings,
  ArrowRight,
  LogOut,
  RefreshCw,
  LockKeyhole,
} from "lucide-react";
import { Brand, ThemeToggle, Tool } from "@/components/workspace";
import { MailList } from "@/components/mail-list";
import {
  Composer,
  History,
  ConversationBar,
  EmptyConversation,
} from "@/components/conversation";
import { cn } from "@/lib/utils";
import { Field } from "@base-ui/react/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Badge } from "@/components/ui/badge";
import type { InternalNote } from "@/db/schema";
import { addNote, setSettled, reply, sync } from "./actions";
import type { Message } from "@/lib/mail";

const samples: Message[] = [
  [
    "mira",
    "Spring workshop dates",
    "Hi there,\n\nI’m planning a weekend with my sister in April. Do you have any Saturday workshops with two spots left? We’re both complete beginners.\n\nThanks so much,\nMira",
  ],
  [
    "leo",
    "Gift voucher",
    "Could you send a printable version of the voucher? It’s a birthday present.",
  ],
  [
    "sara",
    "Private group booking",
    "Hi! Would it be possible to book a private session for eight people in June?",
  ],
].map(([name, subject, body], i) => ({
  id: name,
  thread: name,
  sender: name + "@example.com",
  recipient: "hello@example.org",
  body,
  subject,
  status: "received",
  created_at: "2026-04-0" + (9 - i) + "T10:00:00Z",
}));

export function Gate() {
  const [error, setError] = useState(false),
    [demo, setDemo] = useState(false);
  const [busy, run] = useTransition();
  if (demo)
    return (
      <Desk
        demo
        messages={samples}
        connected={false}
        webhook={false}
        exit={() => setDemo(false)}
      />
    );
  return (
    <main className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between p-4 sm:px-6">
        <Brand />
        <ThemeToggle />
      </header>
      <section className="m-auto flex w-full max-w-sm flex-col gap-6 px-6 pt-6 pb-20">
        <div>
          <div className="mb-5 grid size-10 place-items-center rounded-xl border border-input bg-elevated text-body">
            <LockKeyhole size={19} aria-hidden />
          </div>
          <h1 className="text-2xl font-heading tracking-tight">
            Open your inbox
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Sign in to your workspace.
          </p>
        </div>
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            run(async () => {
              const response = await fetch("/api/auth/sign-in/email", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  email: form.get("email"),
                  password: form.get("password"),
                }),
              }).catch(() => null);
              if (response?.ok) window.location.replace("/");
              else setError(true);
            });
          }}
        >
          <Field.Root className="flex flex-col gap-2">
            <Field.Label className="text-ui font-medium text-body">
              Email
            </Field.Label>
            <Input name="email" type="email" autoComplete="username" required />
          </Field.Root>
          <Field.Root invalid={error} className="flex flex-col gap-2">
            <Field.Label className="text-ui font-medium text-body">
              Password
            </Field.Label>
            <Input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              aria-invalid={error}
              aria-describedby={error ? "login-error" : undefined}
            />
            {error && (
              <p
                id="login-error"
                role="alert"
                className="text-ui text-destructive"
              >
                Check your email and password or try again later.
              </p>
            )}
          </Field.Root>
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight />
          </Button>
        </form>
        <div className="grid border-t pt-5">
          <Button variant="outline" size="lg" onClick={() => setDemo(true)}>
            Explore a sample inbox
          </Button>
        </div>
      </section>
    </main>
  );
}
export function Desk({
  messages,
  connected,
  notes = [],
  settledIds = [],
  revision,
  bridge = false,
  webhook,
  demo = false,
  exit,
}: {
  messages: Message[];
  connected: boolean;
  notes?: InternalNote[];
  settledIds?: string[];
  revision?: string;
  bridge?: boolean;
  webhook: boolean;
  demo?: boolean;
  exit?: () => void;
}) {
  const router = useRouter();
  const [selected, select] = useState<string>(),
    [query, search] = useState(""),
    [note, notify] = useState(""),
    [busy, run] = useTransition();
  const [drafts, setDrafts] = useState<Record<string, string>>({}),
    [local, setLocal] = useState<Message[]>([]);
  const [demoNotes, setDemoNotes] = useState<InternalNote[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [demoSettled, setDemoSettled] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(true);
  const settled = new Set(demo ? demoSettled : settledIds);
  const all = [...local, ...messages];
  const ids = Array.from(new Set(all.map((m) => m.thread)));
  const matched = ids
    .map((id) => all.filter((m) => m.thread === id))
    .filter((ms) =>
      ms.some((m) =>
        [m.sender, m.subject, m.body]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    );
  const activeThreads = matched.filter((ms) => !settled.has(ms[0].thread));
  const closed = matched.filter((ms) => settled.has(ms[0].thread));
  const showClosed = query ? searchExpanded && closed.length > 0 : expanded;
  const threads = showClosed ? [...activeThreads, ...closed] : activeThreads;
  const thread =
    threads.find((ms) => ms[0].thread === selected) ?? threads[0] ?? [];
  const current = thread.find((m) => m.status === "received");
  const draft = current ? (drafts[current.thread] ?? "") : "";
  const waiting =
    messages.some(
      (m) =>
        m.status === "pending" &&
        Date.now() - Date.parse(m.created_at) < 120000,
    ) || note.startsWith("Importing");
  const [slow, setSlow] = useState(false);
  const offline = useInboxPolling(
    !demo && (bridge || webhook || waiting) ? revision : undefined,
    waiting && !slow,
  );
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const end = setTimeout(() => {
      setSlow(true);
      notify((prev) => (prev.startsWith("Importing") ? "" : prev));
    }, 30000);
    return () => clearTimeout(end);
  }, [waiting]);
  function refresh() {
    router.refresh();
    notify("");
  }
  function changeState(ms: Message[]) {
    const id = ms[0].thread;
    const closing = !settled.has(id);
    run(async () => {
      try {
        if (demo)
          setDemoSettled((prev) =>
            closing ? [...prev, id] : prev.filter((x) => x !== id),
          );
        else if (
          !(await setSettled({
            thread: id,
            settled: closing,
            received: ms
              .filter((m) => m.status === "received")
              .map((m) => m.id),
          }))
        ) {
          notify("New mail arrived. Review the conversation before settling.");
          return;
        }
        notify("");
        if (closing && current?.thread === id) {
          const next = activeThreads.find((group) => group[0].thread !== id);
          select(next?.[0].thread);
          if (window.matchMedia("(max-width: 47.99rem)").matches)
            select(undefined);
        }
        if (!closing && current?.thread === id) select(id);
      } catch {
        notify("Could not update the conversation. Try again.");
      }
    });
  }
  const position = threads.indexOf(thread);
  const returnTo = useRef<string | null>(null);
  function open(id: string) {
    select(id);
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 47.99rem)").matches)
        document.getElementById("subject")?.focus({ preventScroll: true });
    });
  }
  function back() {
    returnTo.current = current?.thread ?? "";
    select(undefined);
  }
  useEffect(() => {
    if (selected || returnTo.current === null) return;
    const row = document.getElementById("thread-" + returnTo.current);
    returnTo.current = null;
    (row ?? document.getElementById("mail-search"))?.focus();
  }, [selected]);
  const status = note || (offline ? "Can’t refresh the inbox. Retrying…" : "");
  return (
    <main className="flex h-dvh overflow-hidden md:gap-1 md:py-2 md:pr-2">
      <aside
        className={cn(
          "w-full shrink-0 flex-col md:flex md:w-mailbox",
          selected && current ? "hidden" : "flex",
        )}
      >
        <header className="flex min-h-toolbar shrink-0 items-center justify-between gap-1 px-3 md:pl-4">
          <Brand />
          <div className="flex min-w-0 items-center gap-0.5">
            {demo && <Badge className="mr-1">Demo</Badge>}
            {!demo && (
              <Tool
                label="Settings"
                icon={Settings}
                onClick={() => window.location.assign("/settings")}
              />
            )}
            <ThemeToggle />
            <Tool
              label="Exit inbox"
              icon={LogOut}
              onClick={() =>
                demo
                  ? exit?.()
                  : run(async () => {
                      const res = await fetch("/api/auth/sign-out", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: "{}",
                      }).catch(() => null);
                      if (res?.ok) window.location.replace("/");
                      else notify("Sign out failed. Try again.");
                    })
              }
            />
          </div>
        </header>
        <MailList
          query={query}
          search={(value) => {
            search(value);
            setSearchExpanded(true);
          }}
          count={ids.filter((id) => !settled.has(id)).length}
          threads={activeThreads}
          closed={closed}
          expanded={showClosed}
          setExpanded={(value) => {
            if (query) setSearchExpanded(value);
            else setExpanded(value);
            if (!value && current && settled.has(current.thread))
              select(undefined);
          }}
          changeState={changeState}
          busy={busy}
          active={current?.thread}
          select={open}
          status={status}
          actions={
            !demo && (
              <>
                {connected && !bridge && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        try {
                          const n = await sync();
                          notify(
                            n ? "Importing " + n + " messages…" : "Up to date",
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

                <Tool label="Refresh" icon={RefreshCw} onClick={refresh} />
              </>
            )
          }
        />
      </aside>
      <section
        aria-label="Conversation"
        className={cn(
          "min-w-0 flex-1 flex-col overflow-hidden bg-panel md:flex md:rounded-xl md:border",
          selected && current ? "flex" : "hidden",
        )}
      >
        {current ? (
          <>
            <ConversationBar
              settled={settled.has(current.thread)}
              changeState={() => changeState(thread)}
              busy={busy}
              position={position}
              total={threads.length}
              move={(step) => open(threads[position + step][0].thread)}
              back={back}
            />
            <History
              thread={thread}
              current={current}
              notes={(demo ? demoNotes : notes).filter(
                (n) => n.thread === current.thread,
              )}
            />
            <Composer
              key={current.thread}
              internal={{
                body: noteDrafts[current.thread] ?? "",
                setBody: (body) => {
                  select(current.thread);
                  setNoteDrafts((prev) => ({
                    ...prev,
                    [current.thread]: body,
                  }));
                },
                save: async () => {
                  const data = {
                    thread: current.thread,
                    body: noteDrafts[current.thread].trim(),
                  };
                  if (demo) {
                    const entry = {
                      ...data,
                      author: "Team",
                      id: crypto.randomUUID(),
                      created_at: new Date().toISOString(),
                    };
                    setDemoNotes((prev) => [...prev, entry]);
                  } else await addNote(data);
                  setNoteDrafts((prev) => ({ ...prev, [data.thread]: "" }));
                },
              }}
              recipient={current.sender}
              draft={draft}
              enabled={demo || connected}
              demo={demo}
              note={note}
              busy={busy}
              onDraft={(value) => {
                select(current.thread);
                setDrafts({ ...drafts, [current.thread]: value });
              }}
              send={() => {
                const id = crypto.randomUUID();
                run(async () => {
                  try {
                    if (demo)
                      setLocal((prev) => [
                        {
                          ...current,
                          id,
                          sender: current.recipient,
                          recipient: current.sender,
                          created_at: new Date().toISOString(),
                          body: draft,
                          status: "sent",
                        },
                        ...prev,
                      ]);
                    else await reply(current.thread, draft, id);
                    setDrafts((prev) => ({ ...prev, [current.thread]: "" }));
                    notify("");
                  } catch {
                    notify("Check delivery before trying again.");
                  }
                });
              }}
            />
          </>
        ) : (
          <EmptyConversation
            allSettled={ids.length > 0 && !query && !activeThreads.length}
            query={query}
            automatic={bridge || webhook}
            connected={connected}
          />
        )}
      </section>
    </main>
  );
}
