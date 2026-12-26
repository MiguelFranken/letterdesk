import { BookOpen } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { Brand, ThemeToggle } from "@/components/workspace/controls";

import { LoginGate, Preview } from "./welcome";

function PendingSignIn() {
  return (
    <>
      <div role="status" className="m-auto text-ui text-muted-foreground">
        Loading…
      </div>
      <Preview name="" team="" />
    </>
  );
}

export function LoginFrame({ children }: { children: React.ReactNode }) {
  return (
    <LoginGate>
      <main className="min-h-dvh bg-background p-2 sm:p-3">
        <div className="grid min-h-[calc(100dvh-1.5rem)] grid-rows-[auto_1fr] overflow-hidden rounded-2xl border bg-panel lg:grid-cols-[minmax(28rem,44%)_1fr] lg:p-2">
          <header
            data-testid="login-header"
            className="flex items-center justify-between px-6 py-5 sm:px-10"
          >
            <Link href="/">
              <Brand />
            </Link>
            <nav className="flex flex-wrap items-center justify-end gap-2">
              <Link
                href="/privacy-policy"
                className="px-2 py-1.5 text-ui font-medium text-muted-foreground hover:text-foreground"
              >
                Privacy
              </Link>
              <Link
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-ui font-medium text-muted-foreground hover:bg-selected hover:text-foreground"
                href="/docs"
                prefetch={false}
              >
                <BookOpen size={16} />
                Docs
              </Link>
              <ThemeToggle />
            </nav>
          </header>
          <Suspense fallback={<PendingSignIn />}>{children}</Suspense>
        </div>
      </main>
    </LoginGate>
  );
}
