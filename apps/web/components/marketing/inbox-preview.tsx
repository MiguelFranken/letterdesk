"use client";

import { Inbox, Lock, Mail, MessageCircle, PenLine } from "lucide-react";
import { useEffect, useState } from "react";

import { Avatar, initials } from "@letterdesk/ui/components/avatar";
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
          <span className="ml-auto font-mono text-meta text-muted-foreground">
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
                    <span className="text-meta font-normal text-muted-foreground">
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
          <span className="ml-auto text-meta font-normal text-muted-foreground">
            {thread.channel}
          </span>
        </h3>
        <div className="grid gap-6 p-5 sm:p-9">
          <div>
            <p className="mb-2 text-meta text-muted-foreground">
              {thread.name} · {thread.time}
            </p>
            <p className="w-fit max-w-sm rounded-xl rounded-bl-sm border bg-elevated px-4 py-3 text-reading">
              {thread.message}
            </p>
          </div>
          <div className="rounded-xl border border-warning/20 bg-warning/5 px-4 py-3 text-ui text-body sm:mx-8">
            <p className="mb-1.5 flex items-center gap-2 text-meta text-warning">
              <Lock className="size-3.5" /> Internal note · Alex
            </p>
            {thread.note}
          </div>
          <div className="rounded-xl border border-input bg-elevated px-4 py-4 text-reading shadow-lg md:ml-12">
            <p className="mb-2 flex items-center gap-2 text-meta text-identity">
              <PenLine className="size-3.5" /> Suggested reply
            </p>
            {thread.draft}
          </div>
        </div>
      </div>
    </section>
  );
}
