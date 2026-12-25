import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Gate } from "@/components/inbox/desk";
import { currentSession } from "@/lib/workspace/session";

export default function Login() {
  return (
    <Suspense fallback={null}>
      <SignIn />
    </Suspense>
  );
}

async function SignIn() {
  if (await currentSession()) {
    redirect("/");
  }

  return <Gate />;
}
