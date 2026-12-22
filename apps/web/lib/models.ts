const models = {
  decision: "typesafe-ai/jev",
  generation: "openai/gpt-6-luna",
} as const;

export function modelFor<Task extends keyof typeof models>(task: Task) {
  return models[task];
}
