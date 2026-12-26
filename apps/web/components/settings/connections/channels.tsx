import { ChevronRight } from "lucide-react";

import { useSettings } from "@/hooks/use-settings";
import { catalog } from "@/lib/channels/catalog";

import { SettingsPanel } from "../shared";

export function Channels({
  owner,
  names,
  enabled,
}: {
  owner: boolean;
  names: Record<"instagram" | "resend", string | null | undefined>;
  enabled: Record<"instagram" | "resend", boolean>;
}) {
  const open = useSettings();

  return (
    <SettingsPanel>
      {catalog.map((item) => {
        const description = (
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">
              {item.name}
              {item.available &&
                enabled[item.id] &&
                names[item.id] &&
                names[item.id] !== item.name && (
                  <span className="text-muted-foreground">
                    {" "}
                    · {names[item.id]}
                  </span>
                )}
            </span>
            <span className="mt-1 block text-muted-foreground">
              {item.description}
            </span>
          </span>
        );

        if (!item.available || !owner) {
          return (
            <div key={item.id} className="flex items-center gap-3 p-4">
              {description}
              <span className="text-meta text-muted-foreground">
                {item.available ? "Owners only" : "Coming soon"}
              </span>
            </div>
          );
        }

        return (
          <button
            type="button"
            key={item.id}
            onClick={() => open({ section: "channels", channel: item.id })}
            className="flex w-full text-left items-center gap-3 p-4 hover:bg-selected"
          >
            {description}
            <span
              className={
                enabled[item.id]
                  ? "text-meta text-identity"
                  : "text-meta text-muted-foreground"
              }
            >
              {enabled[item.id] ? "Active" : "Inactive"}
            </span>
            <ChevronRight className="size-4" />
          </button>
        );
      })}
    </SettingsPanel>
  );
}
