import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { catalog } from "@/lib/channels/catalog";

import { SettingsPanel } from "../shared";

export function Channels({
  owner,
  enabled,
}: {
  owner: boolean;
  enabled: Record<"instagram" | "resend", boolean>;
}) {
  return (
    <SettingsPanel>
      {catalog.map((item) => {
        const description = (
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{item.name}</span>
            <span className="mt-1 block text-muted-foreground">
              {item.description}
            </span>
          </span>
        );

        if (!item.available || !owner) {
          return (
            <div key={item.id} className="flex items-center gap-3 p-4">
              {description}
              <span className="text-xs text-muted-foreground">
                {item.available ? "Owners only" : "Coming soon"}
              </span>
            </div>
          );
        }

        return (
          <Link
            key={item.id}
            href={"/settings/channels?channel=" + item.id}
            replace
            scroll={false}
            className="flex items-center gap-3 rounded-t-xl p-4 hover:bg-selected"
          >
            {description}
            <span
              className={
                enabled[item.id]
                  ? "text-xs text-identity"
                  : "text-xs text-muted-foreground"
              }
            >
              {enabled[item.id] ? "Active" : "Inactive"}
            </span>
            <ChevronRight className="size-4" />
          </Link>
        );
      })}
    </SettingsPanel>
  );
}
