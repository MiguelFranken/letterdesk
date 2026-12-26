import Link from "next/link";

import { buttonVariants } from "@letterdesk/ui/components/button";

export function CallToAction() {
  return (
    <section className="flex flex-col items-center gap-6 py-20 text-center sm:py-28">
      <h2 className="max-w-3xl text-hero text-balance">
        Try Letterdesk with sample messages
      </h2>
      <p className="max-w-md text-reading text-pretty text-muted-foreground">
        Explore the inbox without an account. Replies stay in the demo.
      </p>
      <Link
        href="/demo"
        prefetch={false}
        className={buttonVariants({ size: "lg", className: "rounded-full!" })}
      >
        Open the demo
      </Link>
    </section>
  );
}
