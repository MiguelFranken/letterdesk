import { defineAgent } from "eve";
export default defineAgent({
  model: "openai/gpt-6-luna",
  defaultTools: false,
  limits: { sessionTimeoutMs: 360000 },
});
