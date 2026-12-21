export const pages = [
  {
    group: "Workspace",
    id: "developer",
    title: "Developer access",
    description: "Manage API keys and connections to external assistants.",
  },
  {
    group: "Workspace",
    id: "automations",
    title: "Automations",
    description: "Choose what happens when messages reach your inbox.",
    private: true,
  },
  {
    group: "Workspace",
    id: "teams",
    title: "Teams",
    description: "Manage teams, members and invitations for your workspace.",
  },
  {
    group: "Workspace",
    id: "channels",
    title: "Channels",
    description: "Choose where you receive messages and send replies.",
  },
  {
    group: "Reply agent",
    id: "agent",
    title: "Instructions",
    description:
      "Give the agent team-specific facts and examples of your writing style.",
    private: true,
  },
  {
    group: "Reply agent",
    id: "memory",
    title: "Memory",
    description:
      "Review what the agent learns from sent replies. Add or remove writing preferences and stable facts for each team.",
    private: true,
  },
  {
    group: "Reply agent",
    id: "connectors",
    title: "Connectors",
    description:
      "Connect shared MCP tools and choose when the agent needs approval.",
    private: true,
  },
  {
    group: "Personal",
    id: "account",
    title: "Account",
    description: "Manage your appearance and sign-in details.",
  },
] as const satisfies readonly {
  group: string;
  id: string;
  title: string;
  description: string;
  private?: boolean;
}[];
