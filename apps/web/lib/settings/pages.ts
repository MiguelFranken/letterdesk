export const pages = [
  {
    group: "Workspace",
    id: "decisions",
    title: "Inbox intelligence",
    description:
      "Choose what AI can do on its own and what you want to review.",
    private: true,
  },
  {
    group: "Workspace",
    id: "developer",
    title: "Developer access",
    description: "Manage API keys and connections to external assistants.",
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
    group: "Workspace",
    id: "security",
    title: "Security history",
    description:
      "Review access, channel and deletion events. Expand a row to compare actor and target IDs across events.",
    private: true,
  },
  {
    group: "Workspace",
    id: "privacy",
    title: "Data & Privacy",
    description:
      "Request help with personal data or permanently delete this workspace.",
    private: true,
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
    id: "drafting",
    title: "Automatic drafts",
    description:
      "Prepare a reply for review when new mail arrives. Nothing is sent automatically.",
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
] as const satisfies ReadonlyArray<{
  group: string;
  id: string;
  title: string;
  description: string;
  private?: boolean;
}>;

export type Section = (typeof pages)[number]["id"];

export type Destination =
  | { section: "channels"; channel?: "instagram" | "resend"; status?: string }
  | { section: "connectors"; status?: string }
  | { section: Exclude<Section, "channels" | "connectors"> };
