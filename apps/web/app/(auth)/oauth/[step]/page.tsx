import { notFound } from "next/navigation";

import { Approval } from "@/components/auth/approval";
import { currentSession, identity } from "@/lib/workspace/session";

export const metadata = { title: "Authorize access · Letterdesk" };

export default async function OAuth({
  params,
}: {
  params: Promise<{ step: string }>;
}) {
  const { step } = await params;
  if (!["consent", "login"].includes(step)) {
    notFound();
  }

  const member = await identity();
  const login = step === "login" || !(await currentSession());

  return (
    <main className="mx-auto my-20 max-w-lg space-y-5 rounded-xl border bg-panel p-8">
      <h1 className="text-xl font-semibold">Connect to Letterdesk</h1>
      <Approval login={login} workspace={member?.workspace} />
    </main>
  );
}
