export const catalog = [
  {
    id: "resend",
    name: "Resend",
    available: true,
    description: "Receive email and send replies from one mailbox.",
  },
  {
    id: "webhook",
    name: "Webhook",
    available: false,
    description: "Receive events from a custom integration.",
  },
  {
    id: "instagram",
    name: "Instagram",
    available: false,
    description: "Read and reply to direct messages.",
  },
] as const;
export type Mode = "bridge" | "webhook" | "manual";
export type Connection = {
  enabled: boolean;
  address: string;
  mode: Mode;
  version: string;
  hasSecret: boolean;
};
