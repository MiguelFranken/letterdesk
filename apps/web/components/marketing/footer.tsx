import Link from "next/link";

import { Brand, ThemeToggle } from "@/components/workspace/controls";

import { width } from "./styles";

const footer = [
  {
    title: "Product",
    links: [
      ["Shared inbox", "#product"],
      ["How it works", "#workflow"],
      ["AI drafts", "#drafting"],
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
      ["Connect an assistant", "/docs/mcp"],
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

export function Footer() {
  return (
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
                  prefetch={href.startsWith("/docs") ? false : undefined}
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
  );
}
