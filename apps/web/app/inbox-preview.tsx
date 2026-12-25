"use client";

import {
  BookOpen,
  Check,
  Inbox,
  Lock,
  Mail,
  MessageCircle,
  PenLine,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Avatar, initials } from "@letterdesk/ui/components/avatar";
import { Button } from "@letterdesk/ui/components/button";
import { cn } from "@letterdesk/ui/lib/utils";

const threads = [
  {
    channel: "Email",
    name: "Mira Chen",
    subject: "Saturday workshop",
    time: "10:12",
    message:
      "Do you still have two spots for Saturday? My sister and I would love to join.",
    note: "Two seats just opened up. I’ve held them for Mira until Friday.",
    draft:
      "Hi Mira, I’ve saved two spots for you and your sister. Can you confirm by Friday?",
  },
  {
    channel: "Instagram",
    name: "Leo Park",
    subject: "Gift voucher",
    time: "09:48",
    message: "Can I print my gift voucher? It’s a birthday present.",
    note: "The confirmation email includes a printable PDF.",
    draft:
      "Hi Leo, you can print the PDF attached to your confirmation email. Happy gifting!",
  },
  {
    channel: "Email",
    name: "Sara Ellis",
    subject: "Private group booking",
    time: "09:31",
    message: "Could we book a private session for eight people in June?",
    note: "The studio fits ten. Thursdays are still open in June.",
    draft:
      "Hi Sara, we’d love to host all eight of you. Would a Thursday in June work?",
  },
];

export function InboxPreview() {
  const [thread, select] = useState(threads[0]);

  const ChannelIcon = thread.channel === "Email" ? Mail : MessageCircle;

  useEffect(() => {
    // Older account emails sent their token to the homepage fragment.
    if (/^#(verify|invite)=/.test(location.hash)) {
      location.replace("/login" + location.hash);
    }
  }, []);

  return (
    <section
      aria-label="Sample inbox"
      className="overflow-hidden rounded-2xl border bg-panel shadow-xl md:grid md:grid-cols-[32%_1fr]"
    >
      <div className="min-w-0 border-b bg-background md:border-r md:border-b-0">
        <h2 className="flex h-toolbar items-center gap-2 border-b px-5 font-heading">
          <Inbox className="size-4 text-identity" />
          Inbox
          <span className="ml-auto font-mono text-xs text-muted-foreground">
            {threads.length}
          </span>
        </h2>
        <div className="grid grid-cols-3 gap-1 p-2 md:grid-cols-1">
          {threads.map((item) => {
            const active = thread === item;

            return (
              <button
                key={item.name}
                type="button"
                aria-pressed={active}
                onClick={() => select(item)}
                className={cn(
                  "flex min-w-0 items-center justify-center gap-2 rounded-lg px-1 py-3 text-left text-ui md:items-start md:justify-start md:gap-3 md:px-3 md:py-4",
                  active ? "bg-selected" : "hover:bg-muted",
                )}
              >
                <Avatar tone={active ? "accent" : "neutral"}>
                  {initials(item.name)}
                </Avatar>
                <span className="min-w-0 flex-1 max-md:hidden">
                  <span className="flex justify-between gap-2 font-medium">
                    {item.name}
                    <span className="text-xs font-normal text-muted-foreground">
                      {item.time}
                    </span>
                  </span>
                  <span className="mt-1 block truncate text-body">
                    {item.subject}
                  </span>
                  <span className="block truncate text-muted-foreground">
                    {item.message}
                  </span>
                </span>
                <span className="md:hidden">{item.name.split(" ")[0]}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div aria-live="polite">
        <h3 className="flex h-toolbar items-center gap-2 border-b px-5 font-heading">
          <ChannelIcon className="size-4 text-muted-foreground" />
          {thread.subject}
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {thread.channel}
          </span>
        </h3>
        <div className="grid gap-6 p-5 sm:p-9">
          <div>
            <p className="mb-2 text-xs text-muted-foreground">
              {thread.name} · {thread.time}
            </p>
            <p className="w-fit max-w-sm rounded-xl rounded-bl-sm border bg-elevated px-4 py-3 text-reading">
              {thread.message}
            </p>
          </div>
          <div className="rounded-xl border border-warning/20 bg-warning/5 px-4 py-3 text-ui text-body sm:mx-8">
            <p className="mb-1.5 flex items-center gap-2 text-xs text-warning">
              <Lock className="size-3.5" /> Internal note · Alex
            </p>
            {thread.note}
          </div>
          <div className="rounded-xl border border-input bg-elevated px-4 py-4 text-reading shadow-lg md:ml-12">
            <p className="mb-2 flex items-center gap-2 text-xs text-identity">
              <PenLine className="size-3.5" /> Suggested reply
            </p>
            {thread.draft}
          </div>
        </div>
      </div>
    </section>
  );
}

export function DraftExample() {
  const [revised, setRevised] = useState(true);

  return (
    <div className="mt-12 grid overflow-hidden rounded-xl border md:grid-cols-[3fr_2fr] md:divide-x">
      <div className="flex flex-col border-b md:border-0">
        <div className="grid grow place-items-center bg-radial from-elevated to-background p-5 sm:p-12">
          <div className="w-full max-w-md rounded-xl border border-input bg-panel shadow-xl">
            <div className="flex items-center gap-2 border-b px-5 py-3 text-ui text-muted-foreground">
              <Sparkles className="size-4 text-identity" />
              Suggested reply
            </div>
            <div className="flex flex-col gap-4 p-5">
              <p className="min-h-28 text-reading text-body" aria-live="polite">
                {revised
                  ? "Hi Mira, I’ve held two spots for you and your sister until Friday. Can you let me know by then if you’ll join us?"
                  : "Dear Mira, we have reserved two places for Saturday’s workshop. Please confirm your attendance by Friday."}
              </p>
              <div className="flex gap-2">
                <Button
                  variant={revised ? "ghost" : "outline"}
                  aria-pressed={!revised}
                  onClick={() => setRevised(false)}
                >
                  First draft
                </Button>
                <Button
                  variant={revised ? "outline" : "ghost"}
                  aria-pressed={revised}
                  onClick={() => setRevised(true)}
                >
                  Team edit
                </Button>
              </div>
            </div>
          </div>
        </div>
        <p className="p-6 text-reading text-muted-foreground sm:p-8">
          <strong className="font-heading text-foreground">
            Draft review.
          </strong>{" "}
          Compare a suggested reply with a teammate’s edit. You can change the
          wording before it reaches the customer.
        </p>
      </div>
      <div className="flex flex-col">
        <div className="grid grow place-items-center overflow-hidden p-6 sm:p-10">
          <div className="relative isolate w-full max-w-xs rounded-xl border bg-panel p-5 shadow-lg before:absolute before:inset-0 before:-z-10 before:rotate-[-5deg] before:rounded-xl before:border before:bg-elevated">
            <div className="flex items-center gap-2 text-ui font-medium">
              <BookOpen className="size-4 text-identity" /> Team memory
            </div>
            <ul className="mt-5 grid gap-3 text-ui text-body">
              {[
                "Use first names.",
                "Keep the tone warm.",
                "Include the hold deadline.",
              ].map((rule) => (
                <li key={rule} className="flex items-center gap-2">
                  <Check className="size-3.5 text-muted-foreground" />
                  {rule}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="p-6 text-reading text-muted-foreground sm:p-8">
          <strong className="font-heading text-foreground">Team memory.</strong>{" "}
          Letterdesk learns from edited replies. Review and update the guidance
          it uses for future drafts.
        </p>
      </div>
    </div>
  );
}
