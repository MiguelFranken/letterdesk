import { redirect } from "next/navigation";

import { LoginFrame } from "@/components/auth/login-frame";
import { Welcome } from "@/components/auth/welcome";
import { currentSession, identity } from "@/lib/workspace/session";

export const metadata = { title: "Sign in · Letterdesk" };

export default function Login() {
  return (
    <LoginFrame>
      <SignIn />
    </LoginFrame>
  );
}

async function SignIn() {
  if (await identity()) {
    redirect("/inbox");
  }

  const user = (await currentSession())?.user;

  return (
    <Welcome
      person={user ? { name: user.name, email: user.email } : undefined}
    />
  );
}
