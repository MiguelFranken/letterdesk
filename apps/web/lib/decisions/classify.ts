import { decide } from "eve/ai";
import type { DecisionState, DecisionQuestion } from "eve/ai";

import type { Policy } from "@letterdesk/database/policy";

import { modelFor } from "../agent/models";
import {
  topicQuestion,
  priority,
  resolved,
  outstanding,
  matches,
  thresholds,
} from "./questions";
import { priorityIndex } from "./types";
import type { Metadata, Field, Value } from "./types";

export type Mail = {
  status: string;
  subject: string;
  body: string;
  created_at: Date;
};

type Judgment = keyof typeof thresholds;
type Question = Judgment | "topic" | "priority";
type Questions = Partial<Record<Question, DecisionQuestion>>;

export type Outcome = {
  probabilities: Partial<Record<Judgment, number>>;
  data: Metadata;
  close: boolean;
  failed: boolean;
  tokens: number;
  calls: number;
  answers: Partial<Record<Field, string>>;
};

function exchange(mail: Array<Mail>) {
  const conversation = [];
  let budget = 18_000;
  for (const message of [...mail].reverse()) {
    const text = message.body.trim();
    budget -= text.length + message.subject.length + 120;
    if (budget < 0) {
      break;
    }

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
  questions: Questions,
  state: DecisionState,
  signal: AbortSignal,
  result: Outcome,
) {
  const requested = Object.keys(questions).filter(
    (key): key is Question =>
      key === "topic" || key === "priority" || Object.hasOwn(thresholds, key),
  );

  if (!requested.length) {
    return;
  }

  try {
    result.calls++;
    const response = await decide({
      model: modelFor("decision"),
      state,
      questions,
      signal,
      maxRetries: 1,
      providerOptions: { gateway: { transcripts: false } },
    });

    result.tokens += response.usage?.totalTokens ?? 0;
    for (const field of requested) {
      const answer = response.answers[field];
      const question = questions[field];
      if (field === "priority" || field === "topic") {
        if (
          question?.type !== "choice" ||
          answer?.type !== "choice" ||
          !Object.hasOwn(question.criteria, answer.choice)
        ) {
          throw Error("Invalid choice");
        }

        result.answers[field] = answer.choice;
      } else {
        if (answer?.type !== "boolean") {
          throw Error("Missing judgment");
        }

        const value = answer.probability;
        if (!Number.isFinite(value) || value < 0 || value > 1) {
          throw Error("Invalid probability");
        }

        result.probabilities[field] = value;
      }
    }
  } catch {
    result.failed = true;
  }
}

export async function classify(
  policy: Policy,
  previous: Metadata,
  mail: Array<Mail>,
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
    probabilities: {},
  };

  const enabled = (field: Field) =>
    policy[field] !== "off" && data[field]?.by !== "manual";

  const tags = policy.tags.filter((t) => !t.archived);
  const latest = mail.at(-1);
  if (!latest || latest.status !== "received") {
    return result;
  }

  const conversation = exchange(mail);
  const incomplete = conversation.length !== mail.length;
  if (!conversation.length) {
    result.failed = true;

    return result;
  }

  const classifyTopic = enabled("topic") && tags.length > 0;
  const state = {
    availableTopics: classifyTopic
      ? tags.map(({ name, criteria }) => ({ name, criteria }))
      : [],
    conversation,
    timeZone: policy.zone,
    previousTopic: tags.find((t) => t.id === data.topic?.value)?.name ?? null,
  };

  const signal = AbortSignal.timeout(30_000);

  const questions: Questions = {};
  if (classifyTopic) {
    questions.matches = matches;
    if (tags.length > 1) {
      questions.topic = topicQuestion(tags, !!data.topic?.value);
    }
  }

  if (enabled("priority")) {
    questions.priority = priority;
  }

  if (
    followUp &&
    enabled("settle") &&
    !incomplete &&
    !mail.some((m) => m.status === "failed" || m.status === "pending") &&
    latest.body.trim()
  ) {
    questions.resolved = resolved;
    questions.outstanding = outstanding;
  }

  await ask(questions, state, signal, result);

  if (result.failed) {
    return result;
  }

  const { answers, probabilities } = result;
  if (
    probabilities.resolved !== undefined &&
    probabilities.outstanding !== undefined
  ) {
    const complete =
      probabilities.resolved >= thresholds.resolved &&
      probabilities.outstanding <= thresholds.outstanding;

    answers.settle = complete ? "yes" : "no";
  }

  function apply(field: Field, value: string, review = false) {
    const old = data[field];
    if (old?.value === value) {
      return;
    }

    const next: Value = { value, by: "ai" };
    data[field] =
      review || policy[field] === "suggest"
        ? { ...old, suggestion: next }
        : next;
  }

  const topicFits = (probabilities.matches ?? 0) >= thresholds.matches;
  if (topicFits && tags.length === 1) {
    answers.topic = "tag0";
  }

  const tag = tags.find((_, i) => answers.topic === "tag" + i);
  const closing = answers.settle === "yes" && answers.priority !== "urgent";
  if (!closing && topicFits && tag) {
    apply("topic", tag.id);
  }

  const level = answers.priority;
  if (!closing && level && level !== "unknown") {
    const prior = priorityIndex(data.priority?.value);
    apply("priority", level, prior >= 2 && priorityIndex(level) < prior);
  }

  if (closing) {
    if (policy.settle === "suggest") {
      apply("settle", "yes");
    } else {
      result.close = true;
    }
  }

  return result;
}
