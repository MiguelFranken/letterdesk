import type { MessageRow } from "@letterdesk/database/schema";

export function address(value: string) {
  const mail = (value.match(/<([^<>]+)>\s*$/)?.[1] ?? value)
    .trim()
    .toLowerCase();

  if (!/^[a-z0-9._%+~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(mail)) {
    throw Error("Invalid email address");
  }

  return mail;
}

export function parentId(headers: Record<string, string> | null) {
  return (
    Object.entries(headers ?? {})
      .find(([k]) => k.toLowerCase() === "in-reply-to")?.[1]
      .trim() ?? null
  );
}

export function replyHeaders(id: string | null) {
  return id && !/[\r\n]/.test(id)
    ? { "In-Reply-To": id, References: id }
    : undefined;
}

export function subjectLine(subject: string) {
  const safe = subject.replaceAll(/[\r\n]/g, " ");

  return /^re:/i.test(safe) ? safe : "Re: " + safe;
}

export type Message = Omit<
  MessageRow,
  | "signature"
  | "tenantId"
  | "providerId"
  | "internetId"
  | "created_at"
  | "autoSettlement"
> & {
  created_at: string;
  autoSettlement?: string | null;
  total?: number;
  decisionPending?: boolean;
  digest?: string;
  historyVersion?: string | null;
  senderLabel?: string;
  senderPicture?: string;
  recipientLabel?: string;
};

export function displayAddress(value: string, names?: Record<string, string>) {
  if (!value.startsWith("instagram:")) {
    return value;
  }

  return names?.[value] ?? "Instagram user";
}

export function avatarInitial(label: string) {
  return Array.from(label.replace(/^@[^a-zA-Z0-9]*/, ""))[0] ?? "I";
}
