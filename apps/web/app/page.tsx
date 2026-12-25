import { ArrowRight, CheckCheck, Inbox, Lock, Send } from "lucide-react";
import Link from "next/link";

import { Brand, ThemeToggle } from "@/components/workspace/controls";
import { buttonVariants } from "@letterdesk/ui/components/button";

import { DraftExample, InboxPreview } from "./inbox-preview";

export const metadata = {
  title: "Letterdesk · Shared inbox for teams",
  description:
    "Handle email and Instagram messages together. Share private notes, review AI drafts and keep track of conversations that need a reply.",
};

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

const footer = [
  {
    title: "Product",
    links: [
      ["Shared inbox", "#product"],
      ["Workflow", "#workflow"],
      ["AI drafting", "#drafting"],
    ],
  },
  {
    title: "Workspace",
    links: [
      ["Open inbox", "/inbox"],
      ["Sign in", "/login"],
      ["Sample inbox", "/demo"],
    ],
  },
  {
    title: "Developers",
    links: [
      ["Quickstart", "/docs"],
      ["Prepare a reply", "/docs/replies"],
      ["MCP", "/docs/mcp"],
    ],
  },
  {
    title: "Resources",
    links: [
      ["API access", "/docs/access"],
      ["Privacy policy", "/privacy-policy"],
    ],
  },
];

const width = "mx-auto w-full max-w-6xl px-5 sm:px-10";
const heading =
  "text-3xl leading-tight font-heading tracking-[-0.035em] text-balance sm:text-4xl";

function Actions() {
  return (
    <div className="flex flex-wrap gap-3">
      <Link
        href="/login"
        className={buttonVariants({ size: "lg", className: "rounded-full!" })}
      >
        Get started
      </Link>
      <Link
        href="/demo"
        prefetch={false}
        className={buttonVariants({
          variant: "outline",
          size: "lg",
          className: "rounded-full!",
        })}
      >
        Try sample inbox
      </Link>
    </div>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur-xl">
      <div className={width}>
        <div className="flex h-16 items-center justify-between">
          <a href="#top">
            <Brand />
          </a>
          <nav className="flex items-center gap-3 text-ui text-muted-foreground sm:gap-6">
            <a
              className="hidden hover:text-foreground sm:block"
              href="#product"
            >
              Product
            </a>
            <a
              className="hidden hover:text-foreground md:block"
              href="#workflow"
            >
              Workflow
            </a>
            <a
              className="hidden hover:text-foreground sm:block"
              href="#drafting"
            >
              AI drafting
            </a>
            <a
              className="hidden hover:text-foreground md:block"
              href="#developers"
            >
              Developers
            </a>
            <Link
              href="/docs"
              className="hover:text-foreground sm:border-l sm:pl-6"
            >
              Docs
            </Link>
            <Link
              href="/inbox"
              className={buttonVariants({ className: "rounded-full!" })}
            >
              Open inbox
            </Link>
          </nav>
        </div>
      </div>
    </header>
  );
}

function Workflow() {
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

function Developers() {
  return (
    <section id="developers" className="scroll-mt-20 border-b py-24 sm:py-36">
      <h2 className={heading}>Connect the tools you use.</h2>
      <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-0 md:divide-x">
        {guides.map(({ title, detail, href, link }) => (
          <div
            className="flex flex-col items-start gap-3 md:px-8 md:first:pl-0 md:last:pr-0"
            key={title}
          >
            <h3 className="text-base font-heading">{title}</h3>
            <p className="mb-2 grow text-reading text-muted-foreground">
              {detail}
            </p>
            <Link
              href={href}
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

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className={width}>
        <section className="pt-20 pb-16 sm:pt-32 sm:pb-24">
          <h1 className="max-w-3xl text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[1.05] font-heading tracking-[-0.045em] text-balance">
            One shared inbox for email <br className="hidden sm:block" />
            and Instagram messages.
          </h1>
          <div className="mt-9 flex flex-wrap items-center justify-between gap-6">
            <Actions />
            <a
              href="#drafting"
              className="hidden items-center gap-2 rounded-full border p-1 pr-3 text-ui text-muted-foreground hover:text-foreground sm:flex"
            >
              <span className="rounded-full bg-elevated px-2 py-1 text-xs text-body">
                AI
              </span>
              See how drafts work <ArrowRight className="size-3.5" />
            </a>
          </div>
        </section>
        <div id="product" className="relative isolate scroll-mt-28">
          <div
            aria-hidden
            className="absolute inset-x-7 -top-4 -z-10 h-12 rounded-t-2xl border bg-background opacity-50"
          />
          <div
            aria-hidden
            className="absolute inset-x-3 -top-2 -z-10 h-12 rounded-t-2xl border bg-panel"
          />
          <InboxPreview />
        </div>
        <Workflow />
        <section id="drafting" className="scroll-mt-28">
          <h2 className={heading}>
            AI drafts in your team’s voice.
            <span className="block text-muted-foreground">
              You decide what to send.
            </span>
          </h2>
          <DraftExample />
        </section>
        <Developers />
        <section className="flex flex-col items-center gap-10 py-24 text-center sm:py-40">
          <h2 className="text-4xl leading-[1.05] font-heading tracking-[-0.05em] text-balance sm:text-6xl">
            See how it feels <br /> to reply together.
          </h2>
          <Actions />
        </section>
      </main>
      <footer className="border-t py-14">
        <div className={width}>
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-4 lg:grid-cols-5">
            <div className="col-span-2 flex items-center justify-between sm:col-span-4 lg:col-span-1 lg:flex-col lg:items-start">
              <Brand />
              <ThemeToggle />
            </div>
            {footer.map(({ title, links }) => (
              <nav
                key={title}
                aria-label={title}
                className="flex flex-col items-start gap-4 text-ui"
              >
                <h3 className="font-medium">{title}</h3>
                {links.map(([label, href]) => (
                  <Link
                    key={href}
                    href={href}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
