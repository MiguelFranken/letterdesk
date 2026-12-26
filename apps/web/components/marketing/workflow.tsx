import { CheckCheck, Inbox, Lock, Send } from "lucide-react";

import { heading } from "./styles";

const workflow = [
  {
    icon: Inbox,
    title: "Read",
    detail: "Mira asks if she and her sister can join Saturday’s workshop.",
  },
  {
    icon: Lock,
    title: "Add a note",
    detail:
      "Alex holds the spots until Friday and leaves a note only your team can see.",
  },
  {
    icon: Send,
    title: "Reply",
    detail: "You see Alex’s note and ask Mira to confirm by Friday.",
  },
  {
    icon: CheckCheck,
    title: "Settle",
    detail:
      "When Mira confirms, mark the thread as settled so open questions stay visible.",
  },
];

export function Workflow() {
  return (
    <section id="workflow" className="scroll-mt-24 py-20 sm:py-28">
      <h2 className={heading}>Pick up where a teammate left off</h2>
      <p className="mt-4 max-w-xl text-reading text-body">
        Private notes stay in the conversation, so you can see what your team
        has already promised a customer.
      </p>
      <ol className="mt-10 grid gap-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10">
        {workflow.map(({ icon: Icon, title, detail }) => (
          <li
            key={title}
            className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 sm:block sm:border-t sm:pt-5"
          >
            <Icon aria-hidden className="mt-1 size-4 text-identity sm:mt-0" />
            <h3 className="text-subtitle sm:mt-4">{title}</h3>
            <p className="col-start-2 leading-relaxed text-pretty text-muted-foreground sm:mt-2">
              {detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
