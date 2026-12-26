import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { heading } from "./styles";

const guides = [
  {
    title: "Custom dashboards",
    detail:
      "Use the Letterdesk API to show unanswered conversations in your dashboard.",
    href: "/docs",
    link: "Make your first API request",
  },
  {
    title: "AI assistants",
    detail:
      "Use the Model Context Protocol (MCP) to let your assistant read messages and draft replies.",
    href: "/docs/mcp",
    link: "Connect an assistant",
  },
  {
    title: "Access controls",
    detail:
      "Give an integration permission to save drafts without letting it send email.",
    href: "/docs/access",
    link: "Review permissions",
  },
];

export function Developers() {
  return (
    <section id="developers" className="scroll-mt-20 border-b py-20 sm:py-28">
      <h2 className={heading}>Connect your inbox to other tools</h2>
      <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-0 md:divide-x">
        {guides.map(({ title, detail, href, link }) => (
          <div
            className="flex flex-col items-start gap-3 md:px-8 md:first:pl-0 md:last:pr-0"
            key={title}
          >
            <h3 className="text-subtitle">{title}</h3>
            <p className="mb-2 grow text-reading text-muted-foreground">
              {detail}
            </p>
            <Link
              href={href}
              prefetch={false}
              className="flex items-center gap-2 text-ui text-body hover:text-foreground"
            >
              {link} <ArrowRight className="size-3.5" />
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
