import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "@letterdesk/ui/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-transparent text-ui font-medium whitespace-nowrap select-none motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:enabled:bg-foreground active:enabled:bg-body",
        outline:
          "border-input bg-elevated text-body hover:enabled:bg-selected hover:enabled:text-foreground",
        destructive:
          "text-destructive hover:enabled:bg-destructive/10 active:enabled:bg-destructive/15",
        ghost:
          "text-muted-foreground hover:enabled:bg-selected hover:enabled:text-foreground active:enabled:bg-muted",
      },
      size: {
        default: "h-9 px-3 md:h-8 pointer-coarse:min-h-11",
        lg: "h-10 px-4 pointer-coarse:min-h-11",
        icon: "size-8 pointer-coarse:size-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
