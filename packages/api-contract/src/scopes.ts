export const scopes = [
  "threads:read",
  "messages:read",
  "drafts:write",
  "messages:send",
  "threads:write",
] as const;

export type Scope = (typeof scopes)[number];
export const agentScopes = scopes.slice(0, 3);
