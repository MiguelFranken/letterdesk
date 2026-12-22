import type { Policy } from "./policy";
import { decide, type DecisionState } from "eve/ai";
import {
  topicQuestion,
  routingQuestion,
  priority,
  settlement,
  type Choice,
} from "./questions";
import { modelFor } from "../models";
import { levels, type Metadata, type Field, type Value } from "./types";

export type Mail = {
  status: string;
  subject: string;
  body: string;
  created_at: Date;
};

export type Outcome = {
  data: Metadata;
  close: boolean;
  failed: boolean;
  tokens: number;
  calls: number;
  answers: Partial<Record<Field, string>>;
};

function exchange(mail: Mail[]) {
  const conversation = [];
  let budget = 18_000;
  for (const message of [...mail].reverse()) {
    const text = message.body.trim();
    budget -= text.length + message.subject.length + 120;
    if (budget < 0) break;
    conversation.unshift({
      from: message.status === "received" ? "customer" : "support",
      delivery: message.status,
      subject: message.subject,
      text,
      at: message.created_at.toISOString(),
    });
  }
  return conversation;
}

async function ask(
  questions: Partial<Record<Field, Choice>>,
  state: DecisionState,
  signal: AbortSignal,
  result: Outcome,
) {
  if (!Object.keys(questions).length) return;
  try {
    result.calls++;
    const response = await decide({
      model: modelFor("decision"),
      state,
      questions: questions as Record<string, Choice>,
      signal,
      maxRetries: 1,
      providerOptions: { gateway: { transcripts: false } },
    });
    result.tokens += response.usage?.totalTokens ?? 0;
    for (const field of Object.keys(questions) as Field[]) {
      const value = response.answers[field]?.choice;
      if (!value || !Object.hasOwn(questions[field]!.criteria, value))
        throw Error("Invalid choice");
      result.answers[field] = value;
    }
  } catch {
    result.failed = true;
  }
}

export async function classify(
  policy: Policy,
  previous: Metadata,
  mail: Mail[],
  followUp: boolean,
): Promise<Outcome> {
  const data = structuredClone(previous);
  const result: Outcome = {
    data,
    close: false,
    failed: false,
    calls: 0,
    tokens: 0,
    answers: {},
  };

  const enabled = (field: Field) =>
    policy[field] !== "off" && data[field]?.by !== "manual";
  const tags = policy.tags.filter((t) => !t.archived);
  const latest = mail.at(-1);
  if (!latest || latest.status !== "received") return result;
  const conversation = exchange(mail);
  const incomplete = conversation.length !== mail.length;
  if (!conversation.length) {
    result.failed = true;
    return result;
  }
  const state = {
    conversation,
    timeZone: policy.zone,
    previousTopic: tags.find((t) => t.id === data.topic?.value)?.name ?? null,
  };
  const signal = AbortSignal.timeout(30000);

  const questions: Partial<Record<Field, Choice>> = {};
  if (enabled("topic") && tags.length)
    questions.topic = topicQuestion(tags, !!data.topic?.value);
  if (enabled("priority")) questions.priority = priority;
  if (
    followUp &&
    enabled("settle") &&
    !incomplete &&
    !mail.some((m) => m.status === "failed" || m.status === "pending") &&
    latest.body.trim()
  )
    questions.settle = settlement;
  await ask(questions, state, signal, result);

  const answers = result.answers;
  function apply(
    field: Field,
    value: string,
    by: Value["by"] = "ai",
    review = false,
  ) {
    const old = data[field];
    if (old?.value === value) return;
    const next = { value, by };
    data[field] =
      review || policy[field] === "suggest"
        ? { ...old, suggestion: next }
        : next;
  }

  const tag = tags.find((_, i) => answers.topic === "tag" + i);
  const closing = answers.settle === "yes" && answers.priority !== "urgent";
  if (!closing && tag) apply("topic", tag.id);
  const level = answers.priority;
  if (!closing && level && level !== "unknown") {
    const prior = levels.findIndex((l) => l === data.priority?.value);
    apply(
      "priority",
      level,
      "ai",
      prior >= 2 && levels.findIndex((l) => l === level) < prior,
    );
  }

  if (!closing && enabled("team") && policy.routes.length && !result.failed) {
    const mapping = tags.find((t) => t.id === data.topic?.value)?.team;
    if (mapping && policy.routes.some((r) => r.id === mapping))
      apply("team", mapping, "rule", !!data.team?.value);
    else {
      await ask(
        {
          team: routingQuestion(policy.routes),
        },
        state,
        signal,
        result,
      );
      const route = policy.routes.find((_, i) => answers.team === "team" + i);
      if (route) apply("team", route.id, "ai", !!data.team?.value);
    }
  }

  if (result.failed) return { ...result, data: previous, close: false };
  if (closing) {
    if (policy.settle === "suggest") apply("settle", "yes");
    else result.close = true;
  }
  return result;
}
