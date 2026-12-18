import { authenticated } from "@/lib/session";
import { db } from "@/lib/db";
import type { Message } from "@/lib/mail";
import { Desk, Gate } from "./ui";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!(await authenticated())) return <Gate />;
  const rows =
    await db()`select id,thread,subject,sender,recipient,body,status,created_at from messages order by created_at desc`;
  return (
    <Desk
      messages={
        rows.map((m) => ({
          ...m,
          created_at: new Date(m.created_at).toISOString(),
        })) as Message[]
      }
      connected={!!(process.env.INBOX_ADDRESS && process.env.RESEND_API_KEY)}
      bridge={!!process.env.LETTERDESK_BRIDGE_SECRET}
      webhook={!!process.env.RESEND_WEBHOOK_SECRET}
    />
  );
}
