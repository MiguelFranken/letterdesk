import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Gate } from "@/components/inbox/desk";
import { currentSession, identity } from "@/lib/workspace/session";

export const metadata = { title: "Sign in · Letterdesk" };

export default function Login() {
  return (
    <Suspense fallback={null}>
      <SignIn />
    </Suspense>
  );
}

async function SignIn() {
  if (await identity()) {
    redirect("/inbox");
  }

  const user = (await currentSession())?.user;

  return (
    <Gate person={user ? { name: user.name, email: user.email } : undefined} />
  );
}
