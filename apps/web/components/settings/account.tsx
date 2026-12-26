import { ThemeToggle } from "@/components/workspace/controls";
import type { Panel } from "@/lib/api/settings";

import { PasswordSettings } from "./connections/forms";
import { SettingsPanel, SettingsSection } from "./shared";

type Account = Extract<Panel, { section: "account" }>["data"];

export default function AccountSettings({ email, workspace, owner }: Account) {
  return (
    <div className="space-y-10 text-ui">
      <SettingsPanel>
        <div className="space-y-1 p-4 wrap-anywhere">
          <p className="font-medium">{email}</p>
          <p className="text-muted-foreground">
            {workspace} · {owner ? "Owner" : "Member"}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <div>
            <p className="font-medium">Appearance</p>
            <p className="text-muted-foreground">
              Choose a theme for this browser.
            </p>
          </div>
          <ThemeToggle />
        </div>
      </SettingsPanel>
      <SettingsSection title="Security">
        <PasswordSettings />
      </SettingsSection>
    </div>
  );
}
