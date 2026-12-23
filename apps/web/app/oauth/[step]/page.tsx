import { notFound } from "next/navigation";

import { identity } from "@/lib/workspace/session";

import { Approval } from "./approval";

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

  return (
    <main className="mx-auto my-20 max-w-lg space-y-5 rounded-xl border bg-panel p-8">
      <h1 className="text-xl font-semibold">Connect to Letterdesk</h1>
      <Approval login={step === "login"} workspace={member?.workspace} />
    </main>
  );
}
