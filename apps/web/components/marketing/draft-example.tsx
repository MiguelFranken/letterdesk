"use client";

import { BookOpen, Check, Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@letterdesk/ui/components/button";

export function DraftExample() {
  const [revised, setRevised] = useState(true);

  return (
    <div className="mt-12 grid overflow-hidden rounded-xl border md:grid-cols-[3fr_2fr] md:divide-x">
      <div className="flex flex-col border-b md:border-0">
        <div className="grid grow place-items-center bg-radial from-elevated to-background p-5 sm:p-12">
          <div className="w-full max-w-md rounded-xl border border-input bg-panel shadow-xl">
            <div className="flex items-center gap-2 border-b px-5 py-3 text-ui text-muted-foreground">
              <Sparkles className="size-4 text-identity" />
              Suggested reply
            </div>
            <div className="flex flex-col gap-4 p-5">
              <p className="min-h-28 text-reading text-body" aria-live="polite">
                {revised
                  ? "Hi Mira, I’ve held two spots for you and your sister until Friday. Can you let me know by then if you’ll join us?"
                  : "Dear Mira, we have reserved two places for Saturday’s workshop. Please confirm your attendance by Friday."}
              </p>
              <div className="flex gap-2">
                <Button
                  variant={revised ? "ghost" : "outline"}
                  aria-pressed={!revised}
                  onClick={() => setRevised(false)}
                >
                  First draft
                </Button>
                <Button
                  variant={revised ? "outline" : "ghost"}
                  aria-pressed={revised}
                  onClick={() => setRevised(true)}
                >
                  Team edit
                </Button>
              </div>
            </div>
          </div>
        </div>
        <p className="p-6 text-reading text-muted-foreground sm:p-8">
          <strong className="font-heading text-foreground">
            Draft review.
          </strong>{" "}
          Compare a suggested reply with a teammate’s edit. You can change the
          wording before it reaches the customer.
        </p>
      </div>
      <div className="flex flex-col">
        <div className="grid grow place-items-center overflow-hidden p-6 sm:p-10">
          <div className="relative isolate w-full max-w-xs rounded-xl border bg-panel p-5 shadow-lg before:absolute before:inset-0 before:-z-10 before:rotate-[-5deg] before:rounded-xl before:border before:bg-elevated">
            <div className="flex items-center gap-2 text-ui font-medium">
              <BookOpen className="size-4 text-identity" /> Team memory
            </div>
            <ul className="mt-5 grid gap-3 text-ui text-body">
              {[
                "Use first names.",
                "Keep the tone warm.",
                "Include the hold deadline.",
              ].map((rule) => (
                <li key={rule} className="flex items-center gap-2">
                  <Check className="size-3.5 text-muted-foreground" />
                  {rule}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="p-6 text-reading text-muted-foreground sm:p-8">
          <strong className="font-heading text-foreground">Team memory.</strong>{" "}
          Letterdesk learns from edited replies. Review and update the guidance
          it uses for future drafts.
        </p>
      </div>
    </div>
  );
}
