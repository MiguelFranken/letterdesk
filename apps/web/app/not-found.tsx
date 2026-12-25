import Link from "next/link";

import { Brand } from "@/components/workspace/controls";
import { buttonVariants } from "@letterdesk/ui/components/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <Brand />
      <h1 className="text-xl font-heading">We couldn’t find this page.</h1>
      <Link href="/" className={buttonVariants()}>
        Go home
      </Link>
    </main>
  );
}
