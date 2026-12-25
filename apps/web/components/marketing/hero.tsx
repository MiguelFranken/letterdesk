import { ArrowRight } from "lucide-react";

import { Actions } from "./actions";

export function Hero() {
  return (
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
  );
}
