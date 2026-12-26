"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";

import { configureDecisions } from "@/actions/decisions";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import { useRefreshSettings } from "@/hooks/use-settings";
import { fields } from "@/lib/decisions/types";
import { typingDelay } from "@/lib/settings/autosave";
import type { Policy } from "@letterdesk/database/policy";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { Select } from "@letterdesk/ui/components/select";

import { SettingsPanel, SettingsSection } from "../shared";

const titles = {
  topic: "Tag conversations",
  priority: "Set priority",
  settle: "Settle conversations",
};

type Tag = Policy["tags"][number];

const control = "rounded-md border bg-background px-2 py-1.5 text-ui";

const writes = pendingWrites<Policy>();

export function DecisionSettings({
  config,
  version,
}: {
  config: Policy;
  version: string | null;
}) {
  const refresh = useRefreshSettings();
  const {
    value: policy,
    saved,
    update: change,
  } = useAutosave(
    writes,
    "decisions",
    { value: config, version },
    async (next, previous) => {
      const result = await configureDecisions(next, previous.version);
      if (!result.version) {
        throw Error(result.error);
      }

      refresh("decisions");

      return { value: next, version: result.version };
    },
    "Couldn’t save inbox settings. Previous settings restored. Check the time zone and tag names.",
  );

  const [drafts, setDrafts] = useState<Array<Tag>>([]);

  function update(patch: Partial<Policy>, delay = 0) {
    change({ ...policy, ...patch }, delay);
  }

  function editTag(id: string, patch: Partial<Tag>) {
    const draft = drafts.find((tag) => tag.id === id);
    if (draft) {
      const next = { ...draft, ...patch };
      if (!next.name.trim() || !next.criteria.trim()) {
        setDrafts(drafts.map((tag) => (tag.id === id ? next : tag)));

        return;
      }

      setDrafts(drafts.filter((tag) => tag.id !== id));
      update({ tags: [...policy.tags, next] }, typingDelay);

      return;
    }

    const tags = policy.tags.map((tag) =>
      tag.id === id ? { ...tag, ...patch } : tag,
    );

    update({ tags }, patch.archived === undefined ? typingDelay : 0);
  }

  function archive(tag: Tag) {
    if (drafts.includes(tag)) {
      setDrafts(drafts.filter((item) => item.id !== tag.id));

      return;
    }

    const previous = saved.value.tags.find((item) => item.id === tag.id);
    editTag(tag.id, {
      name: tag.name.trim() || previous?.name || "",
      criteria: tag.criteria.trim() || previous?.criteria || "",
      archived: !tag.archived,
    });
  }

  function addTag() {
    const tag = {
      id: crypto.randomUUID(),
      name: "",
      criteria: "",
      color: "#6366f1",
      archived: false,
    };

    setDrafts([...drafts, tag]);
  }

  const descriptions = {
    topic: "Pick the tag that best matches the main request.",
    priority: "Flag time-sensitive requests based on deadlines and impact.",
    settle:
      policy.settle === "automatic"
        ? "Settle resolved follow-ups after 60 seconds. You can cancel during the countdown."
        : "Check whether a follow-up still needs a reply.",
  };

  return (
    <div className="space-y-10 text-ui">
      <div className="space-y-2">
        <SettingsPanel>
          {fields.map((field) => (
            <div
              key={field}
              className="flex items-center justify-between gap-3 p-4"
            >
              <span>
                <span className="block font-medium">{titles[field]}</span>
                <span className="text-muted-foreground">
                  {descriptions[field]}
                </span>
              </span>
              <Select
                aria-label={titles[field]}
                className="h-8 shrink-0 bg-background px-2"
                value={policy[field]}
                items={[
                  { value: "off", label: "Off" },
                  { value: "suggest", label: "Suggest" },
                  { value: "automatic", label: "Automatic" },
                ]}
                onValueChange={(mode) => update({ [field]: mode })}
              />
            </div>
          ))}
          {policy.priority !== "off" && (
            <label className="flex flex-wrap items-center justify-between gap-3 p-4">
              Time zone for deadlines
              <Input
                className="max-w-56"
                value={policy.zone}
                placeholder="Europe/Berlin"
                onChange={(event) =>
                  update({ zone: event.target.value }, typingDelay)
                }
                required
              />
            </label>
          )}
        </SettingsPanel>
        <p className="text-meta text-muted-foreground">
          Changes dismiss pending suggestions and stop active timers.
        </p>
      </div>
      <SettingsSection
        title="Topic tags"
        action={
          <Button type="button" variant="outline" onClick={addTag}>
            <Plus size={15} /> Add tag
          </Button>
        }
      >
        {policy.tags.length + drafts.length === 0 ? (
          <p className="text-muted-foreground">
            Add a topic you often hear about, like bookings or gift cards.
          </p>
        ) : (
          <SettingsPanel>
            {[...policy.tags, ...drafts].map((tag) => (
              <TagEditor
                key={tag.id}
                tag={tag}
                isNew={drafts.includes(tag)}
                edit={(patch) => editTag(tag.id, patch)}
                archive={() => archive(tag)}
              />
            ))}
          </SettingsPanel>
        )}
      </SettingsSection>
    </div>
  );
}

function TagEditor({
  tag,
  isNew,
  edit,
  archive,
}: {
  tag: Tag;
  isNew: boolean;
  edit: (patch: Partial<Tag>) => void;
  archive: () => void;
}) {
  const [open, setOpen] = useState(isNew);

  return (
    <details
      className="group"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
        <span
          className="size-3 shrink-0 rounded-full"
          style={{ backgroundColor: tag.color }}
        />
        <span className="min-w-0 flex-1 truncate font-medium">
          {tag.name || "New tag"}
        </span>
        {tag.archived && (
          <span className="text-muted-foreground">Archived</span>
        )}
        <ChevronRight className="size-4 shrink-0 group-open:rotate-90" />
      </summary>
      <div className="space-y-3 px-4 pb-4">
        {!tag.archived && (
          <>
            <div className="flex items-center gap-3">
              <input
                aria-label="Tag color"
                type="color"
                className="size-8 shrink-0 cursor-pointer"
                value={tag.color}
                onChange={(event) => edit({ color: event.target.value })}
              />
              <Input
                required
                maxLength={64}
                aria-label="Tag name"
                placeholder="Gift cards"
                value={tag.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            </div>
            <label className="block space-y-1">
              <span>When to use this tag</span>
              <textarea
                className={control + " w-full"}
                rows={3}
                required
                maxLength={400}
                placeholder="Questions about buying, redeeming or extending a gift card."
                value={tag.criteria}
                onChange={(event) => edit({ criteria: event.target.value })}
              />
            </label>
          </>
        )}
        <Button type="button" variant="ghost" onClick={archive}>
          {tag.archived && "Restore tag"}
          {!tag.archived && (isNew ? "Remove tag" : "Archive tag")}
        </Button>
      </div>
    </details>
  );
}
