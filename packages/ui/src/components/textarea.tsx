import { cn } from "@letterdesk/ui/lib/utils";

export function Textarea({
  className,
  ...props
}: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "field-sizing-content max-h-[28dvh] min-h-16 w-full resize-none bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-60 md:text-sm md:leading-6",
        className,
      )}
      {...props}
    />
  );
}
