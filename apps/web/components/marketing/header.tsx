import Link from "next/link";

import { Brand } from "@/components/workspace/controls";
import { buttonVariants } from "@letterdesk/ui/components/button";

import { width } from "./styles";

export function Header() {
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
              Shared inbox
            </a>
            <a
              className="hidden hover:text-foreground md:block"
              href="#workflow"
            >
              How it works
            </a>
            <a
              className="hidden hover:text-foreground sm:block"
              href="#drafting"
            >
              AI drafts
            </a>
            <a
              className="hidden hover:text-foreground md:block"
              href="#developers"
            >
              Developers
            </a>
            <Link
              href="/docs"
              prefetch={false}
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
