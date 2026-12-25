import Link from "next/link";

import { buttonVariants } from "@letterdesk/ui/components/button";

export function Actions() {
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
