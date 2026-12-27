export const panels = {
  account: () => import("./account"),
  security: () => import("./workspace/security"),
  privacy: () => import("./workspace/privacy"),
  channels: () => import("./connections/settings"),
  teams: () =>
    import("./workspace/team").then((m) => ({ default: m.TeamSettings })),
  developer: () =>
    import("./access/developer").then((m) => ({ default: m.Developer })),
  drafting: () =>
    import("./agent/drafting").then((m) => ({ default: m.DraftingSettings })),
  memory: () =>
    import("./agent/memory").then((m) => ({ default: m.MemorySettings })),
  agent: () =>
    import("./agent/profile").then((m) => ({ default: m.AgentSettings })),
  connectors: () =>
    import("./connections/connectors").then((m) => ({ default: m.Connectors })),
  decisions: () =>
    import("./workspace/decisions").then((m) => ({
      default: m.DecisionSettings,
    })),
};
