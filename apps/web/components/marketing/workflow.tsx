import { ArrowRight, CheckCheck, Inbox, Lock, Send } from "lucide-react";

import { heading } from "./styles";

const workflow = [
  {
    icon: Inbox,
    title: "Receive",
    detail: "Read email and Instagram messages in one shared inbox.",
  },
  {
    icon: Lock,
    title: "Discuss",
    detail: "Leave a private note in the thread for the next teammate.",
  },
  {
    icon: Send,
    title: "Reply",
    detail: "Review a suggested reply or write your own, then send it.",
  },
  {
    icon: CheckCheck,
    title: "Settle",
    detail: "Move finished threads aside so open questions stay visible.",
  },
];

export function Workflow() {
  return (
    <section id="workflow" className="scroll-mt-24 py-24 sm:py-36">
      <h2 className={heading}>
        From first message to final reply.
        <span className="block text-muted-foreground">
          Everyone can pick up the thread.
        </span>
      </h2>
      <ol className="mt-12 grid gap-8 sm:mt-16 md:grid-cols-4 md:gap-10">
        {workflow.map(({ icon: Icon, title, detail }, index) => (
          <li key={title} className="relative">
            <h3 className="flex items-center gap-3 rounded-lg border px-5 py-4 text-reading font-medium">
              <Icon className="size-4 text-muted-foreground" />
              {title}
            </h3>
            {index < workflow.length - 1 && (
              <ArrowRight className="absolute top-5 -right-7 hidden size-4 text-muted-foreground md:block" />
            )}
            <p className="mt-4 leading-relaxed text-muted-foreground">
              {detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
