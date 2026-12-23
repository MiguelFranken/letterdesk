import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "@letterdesk/ui/lib/utils";

const badgeVariants = cva(
  "inline-flex w-fit max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs leading-4 font-medium tabular-nums [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border bg-elevated text-muted-foreground",
        secondary: "bg-selected text-body",
        destructive: "bg-destructive/10 text-destructive",
        success: "bg-identity/10 text-identity",
        pending: "bg-warning/10 text-warning",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Badge({
  variant,
  className,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, className }))}
      {...props}
    />
  );
}
