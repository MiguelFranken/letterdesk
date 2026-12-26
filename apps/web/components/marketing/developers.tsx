import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { heading } from "./styles";

const guides = [
  {
    title: "REST API",
    detail:
      "Build a dashboard that shows which conversations still need a reply.",
    href: "/docs",
    link: "Make your first request",
  },
  {
    title: "Letterdesk MCP",
    detail:
      "Let your assistant read a thread and prepare a draft for your team to review.",
    href: "/docs/mcp",
    link: "Connect an assistant",
  },
  {
    title: "Access controls",
    detail:
      "Choose which integrations can read messages, save drafts or send email.",
    href: "/docs/access",
    link: "Explore permissions",
  },
];

export function Developers() {
  return (
    <section id="developers" className="scroll-mt-20 border-b py-24 sm:py-36">
      <h2 className={heading}>Connect the tools you use.</h2>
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
