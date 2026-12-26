import { Input as InputPrimitive } from "@base-ui/react/input";

import { cn } from "@letterdesk/ui/lib/utils";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-md border border-input bg-elevated px-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:focus:ring-destructive motion-safe:transition-colors md:h-9 md:text-ui pointer-coarse:min-h-11",
        className,
      )}
      {...props}
    />
  );
}
