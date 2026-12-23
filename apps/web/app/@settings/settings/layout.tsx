import { redirect } from "next/navigation";
import { Suspense } from "react";

import SettingsDialog from "@/app/settings/dialog";
import { SettingsNav } from "@/app/settings/navigation";
import { identity } from "@/lib/workspace/session";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SettingsDialog>
      <Suspense
        fallback={
          <div
            aria-hidden
            className="h-16 shrink-0 border-r bg-panel p-4 md:h-full md:w-60"
          >
            <div className="h-9 rounded bg-muted motion-safe:animate-pulse" />
          </div>
        }
      >
        <Navigation />
      </Suspense>
      {children}
    </SettingsDialog>
  );
}

async function Navigation() {
  const who = await identity();
  if (!who) {
    redirect("/");
  }

  return <SettingsNav owner={who.owner} />;
}
