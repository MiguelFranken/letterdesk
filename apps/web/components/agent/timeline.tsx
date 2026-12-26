import {
  Brain,
  Check,
  LoaderCircle,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { memo } from "react";

import type { Step } from "@/lib/agent/stream";

const states = {
  requested: "Requested",
  running: "Running",
  completed: "Completed",
  failed: "Unsuccessful",
};

const Activity = memo(function Activity({
  step,
  active,
}: {
  step: Step;
  active: boolean;
}) {
  if (step.activity === "text") {
    return (
      <p className="whitespace-pre-wrap wrap-anywhere text-body">{step.text}</p>
    );
  }

  if (step.activity === "card") {
    return null;
  }

  const thinking = step.activity === "thinking";
  const Icon = thinking ? Brain : Wrench;
  const running = thinking ? active : step.state === "running";
  const failed = !thinking && step.state === "failed";

  return (
    <div className="flex items-center gap-2 text-ui text-muted-foreground">
      <Icon size={14} className="shrink-0" />
      {thinking ? (
        <span>{active ? "Thinking…" : "Thought"}</span>
      ) : (
        <>
          <span className="min-w-0 wrap-anywhere">{step.label}</span>
          <span className="ml-auto text-meta">{states[step.state]}</span>
        </>
      )}
      {running && (
        <LoaderCircle size={13} className="shrink-0 motion-safe:animate-spin" />
      )}
      {failed && <TriangleAlert size={13} className="shrink-0 text-warning" />}
      {!thinking && step.state === "completed" && (
        <Check size={13} className="shrink-0" />
      )}
    </div>
  );
});

export function Timeline({
  steps,
  streaming,
  card,
  answer,
  children,
}: {
  steps: Array<Step>;
  streaming: boolean;
  card: boolean;
  answer: string;
  children?: React.ReactNode;
}) {
  // Replace the streamed part in place. Earlier narration remains separate
  // from both the copy action and the editable customer message.
  const slot = steps.findLastIndex((step) =>
    card
      ? step.activity === "card"
      : step.activity === "text" && step.text.trim() === answer.trim(),
  );

  return (
    <>
      {steps.map((step, index) =>
        index === slot ? (
          <div key="answer">{children}</div>
        ) : (
          <Activity
            key={index}
            step={step}
            active={streaming && index === steps.length - 1}
          />
        ),
      )}
      {slot === -1 && children}
    </>
  );
}
