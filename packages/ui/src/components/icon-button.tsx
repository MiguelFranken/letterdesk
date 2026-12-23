import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "./button";

export type IconButtonProps = Omit<
  ComponentProps<typeof Button>,
  "children" | "size" | "aria-label"
> & {
  label: string;
  icon: LucideIcon;
};

export function IconButton({ label, icon: Icon, ...props }: IconButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      title={label}
      {...props}
      size="icon"
      aria-label={label}
    >
      <Icon aria-hidden />
    </Button>
  );
}
