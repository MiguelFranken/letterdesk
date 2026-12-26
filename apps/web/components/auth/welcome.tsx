"use client";

import {
  BookOpen,
  ArrowRight,
  Check,
  Inbox,
  Lock,
  Mail,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";

import { onboard, confirmAddress } from "@/actions/auth";
import { setupChannels } from "@/actions/settings/channels";
import { Brand, ThemeToggle } from "@/components/workspace/controls";
import { textField } from "@/lib/form";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";

type Person = { name: string; email: string };

function Preview({ team, name }: { team: string; name: string }) {
  return (
    <aside
      aria-hidden
      className="hidden min-w-0 place-items-center rounded-2xl bg-elevated bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[18px_18px] p-10 lg:grid"
    >
      <div className="w-full max-w-md">
        <div className="mb-4 flex items-center justify-between px-1 text-xs text-muted-foreground">
          <span>Inbox preview</span>
          <span>Sample conversation</span>
        </div>
        <div className="overflow-hidden rounded-2xl border bg-panel shadow-sm">
          <div className="flex items-center gap-2 border-b px-6 py-4 font-medium">
            <Inbox size={17} className="shrink-0 text-identity" />
            <span className="truncate">{team || "Team inbox"}</span>
          </div>
          <div className="grid gap-6 p-6">
            <div className="flex items-end gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-selected text-xs">
                M
              </span>
              <div>
                <div className="mb-1.5 text-xs text-muted-foreground">
                  Mira · 10:12
                </div>
                <p className="rounded-xl rounded-bl-sm border bg-elevated px-4 py-3">
                  Do you still have two spots for Saturday?
                </p>
              </div>
            </div>
            <div className="mx-9 rounded-xl border border-warning/20 bg-warning/5 p-3 text-ui">
              <div className="mb-1.5 flex items-center gap-2 text-xs text-warning">
                <Lock size={13} />
                Internal note · Alex
              </div>
              Two seats just opened up. I’ve held them for Mira.
            </div>
            <div className="justify-self-end">
              <div className="mb-1.5 text-right text-xs text-muted-foreground wrap-anywhere">
                {name || "You"} · 10:16
              </div>
              <p className="rounded-xl rounded-br-sm bg-outgoing px-4 py-3">
                Yes! I’ve saved two places for you.
              </p>
            </div>
            <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Check className="text-identity" size={14} />
              Settled
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

function Entry({
  label,
  ...props
}: { label: string } & React.ComponentProps<"input">) {
  return (
    <label className="grid gap-1.5 text-ui font-medium">
      {label}
      <Input
        className="rounded-lg font-normal md:h-11 md:text-sm"
        required
        {...props}
      />
    </label>
  );
}

export function Welcome({
  person,
  demo,
}: {
  person?: Person;
  demo: () => void;
}) {
  const account = person;
  const [notice, inform] = useState("");
  const [invite, setInvite] = useState("");
  const [verification, setVerification] = useState("");
  const [register, setRegister] = useState(false);
  const [name, setName] = useState(person?.name ?? "");
  const [mode, choose] = useState<"create" | "join">("create");
  const [team, setTeam] = useState("");
  const [done, finish] = useState(false);
  const [error, showError] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => {
    function readMailLink() {
      const token = new URLSearchParams(location.hash.slice(1)).get("verify");
      if (token) {
        inform("");
        showError("");
        setRegister(false);
        setVerification(token);
        history.replaceState(null, "", location.pathname);
      }

      const code = new URLSearchParams(location.hash.slice(1)).get("invite");
      if (code) {
        sessionStorage.setItem("invite", code);
        history.replaceState(null, "", location.pathname);
        if (!person) {
          inform(
            "You’re invited. Sign in or create an account with the invited email address.",
          );
        }
      }

      const saved = sessionStorage.getItem("invite");
      if (saved) {
        setInvite(saved);
        choose("join");
      }
    }

    readMailLink();
    window.addEventListener("hashchange", readMailLink);

    return () => window.removeEventListener("hashchange", readMailLink);
  }, [person]);

  const title = verification
    ? "Confirm your email"
    : done
      ? "Your team is ready"
      : account
        ? "Set up your team"
        : register
          ? "Create your account"
          : "Open your inbox";

  const subtitle = verification
    ? "Only continue if you requested this Letterdesk account."
    : done
      ? "Connect an email address now or later in Settings."
      : account
        ? "Start a shared inbox or use a code from your workspace owner."
        : register
          ? "Use your own login to work together in one inbox."
          : "Sign in to your Letterdesk workspace.";

  async function switchAccount() {
    if (account) {
      const res = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).catch(() => null);

      if (res?.ok) {
        location.replace("/login");
      } else {
        showError("Couldn’t log out. Try again.");
      }
    } else {
      setVerification("");
      setRegister(!register);
      showError("");
    }
  }

  return (
    <main className="min-h-dvh bg-background p-2 sm:p-3">
      <div className="grid min-h-[calc(100dvh-1.5rem)] overflow-hidden rounded-2xl border bg-panel lg:grid-cols-[minmax(28rem,44%)_1fr] lg:p-2">
        <section className="flex min-w-0 flex-col">
          <header
            data-testid="login-header"
            className="flex items-center justify-between px-6 py-5 sm:px-10"
          >
            <Link href="/">
              <Brand />
            </Link>
            <nav className="flex flex-wrap items-center justify-end gap-2">
              <Link
                href="/privacy-policy"
                className="px-2 py-1.5 text-ui font-medium text-muted-foreground hover:text-foreground"
              >
                Privacy
              </Link>
              <Link
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-ui font-medium text-muted-foreground hover:bg-selected hover:text-foreground"
                href="/docs"
              >
                <BookOpen size={16} />
                Docs
              </Link>
              <ThemeToggle />
            </nav>
          </header>
          <div className="mx-auto my-auto w-full max-w-lg px-6 py-10 sm:px-10">
            {!verification && (account || register) && (
              <p className="mb-4 text-xs font-medium text-identity">
                Step {done ? 3 : account ? 2 : 1} of 3
              </p>
            )}
            <h1 className="text-3xl font-heading tracking-tight sm:text-4xl">
              {title}
            </h1>
            <p className="mt-3 mb-8 text-sm leading-relaxed text-muted-foreground">
              {subtitle}
            </p>
            {notice && (
              <p
                role="status"
                className="mb-5 rounded-lg border bg-elevated p-3 text-ui text-identity"
              >
                {notice}
              </p>
            )}
            {verification ? (
              <Button
                className="w-full"
                size="lg"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    const ok = await confirmAddress(verification).catch(
                      () => false,
                    );

                    setVerification("");
                    if (ok) {
                      inform("Email confirmed. Sign in to continue.");
                    } else {
                      showError(
                        "That link is invalid or expired. Sign in to request another.",
                      );
                    }
                  })
                }
              >
                Confirm email
                <ArrowRight />
              </Button>
            ) : done ? (
              <div className="grid gap-3">
                <Button size="lg" onClick={() => start(() => setupChannels())}>
                  <Mail />
                  Connect a channel
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => location.replace("/inbox")}
                >
                  Open inbox
                </Button>
              </div>
            ) : account ? (
              <form
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = new FormData(e.currentTarget).get("code");
                  showError("");
                  start(async () => {
                    const ok = await onboard(
                      mode === "create" ? { mode, name: team } : { mode, code },
                    ).catch(() => false);

                    if (!ok) {
                      showError(
                        mode === "join"
                          ? "Check the code. It may have expired or already been used."
                          : "Couldn’t create the team. Check the name and try again.",
                      );
                    } else if (mode === "join") {
                      sessionStorage.removeItem("invite");
                      location.replace("/inbox");
                    } else {
                      sessionStorage.removeItem("invite");
                      finish(true);
                    }
                  });
                }}
              >
                <div className="flex gap-2 rounded-xl bg-muted p-1">
                  {(["create", "join"] as const).map((value) => (
                    <button
                      type="button"
                      disabled={busy}
                      key={value}
                      aria-pressed={mode === value}
                      className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg text-ui text-muted-foreground aria-pressed:bg-selected aria-pressed:text-foreground"
                      onClick={() => {
                        choose(value);
                        showError("");
                      }}
                    >
                      {value === "create" ? (
                        <>
                          <Users size={15} />
                          Create team
                        </>
                      ) : (
                        "Join team"
                      )}
                    </button>
                  ))}
                </div>
                {mode === "create" ? (
                  <Entry
                    key="team"
                    label="Team name"
                    value={team}
                    maxLength={80}
                    onChange={(e) => setTeam(e.target.value)}
                    placeholder="Studio support"
                  />
                ) : (
                  <Entry
                    key="code"
                    value={invite}
                    onChange={(e) => setInvite(e.target.value)}
                    name="code"
                    label="Invitation code"
                    autoComplete="off"
                    placeholder="Paste your one-use code"
                  />
                )}
                <div className="flex items-center gap-3 rounded-xl border p-4">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-identity/10 text-identity uppercase">
                    {account.name[0]}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{account.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {account.email}
                    </p>
                  </div>
                </div>
                <Button
                  type="submit"
                  size="lg"
                  disabled={busy || (mode === "create" && !team.trim())}
                >
                  {busy
                    ? "Please wait…"
                    : mode === "create"
                      ? "Create shared inbox"
                      : "Join workspace"}
                  <ArrowRight />
                </Button>
              </form>
            ) : (
              <form
                className="grid gap-4"
                method="post"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  const email = textField(form, "email").trim();
                  showError("");
                  start(async () => {
                    const response = await fetch(
                      register
                        ? "/api/auth/sign-up/email"
                        : "/api/auth/sign-in/email",
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          email,
                          password: form.get("password"),
                          name: register ? name.trim() : undefined,
                        }),
                      },
                    ).catch(() => null);

                    const failure: unknown =
                      response?.status === 403
                        ? await response.json().catch(() => null)
                        : null;

                    if (
                      failure &&
                      typeof failure === "object" &&
                      "code" in failure &&
                      failure.code === "EMAIL_NOT_VERIFIED"
                    ) {
                      inform(
                        "Check your inbox for a new confirmation link. Confirm your email, then sign in.",
                      );
                    } else if (!response?.ok) {
                      showError(
                        register
                          ? "Couldn’t register. Try signing in or check your details."
                          : "Check your email and password or try again later.",
                      );
                    } else if (register) {
                      setRegister(false);
                      inform(
                        "Check your email to confirm your account, then sign in. If you already have an account, sign in directly.",
                      );
                    } else {
                      location.replace("/inbox");
                    }
                  });
                }}
              >
                {register && (
                  <Entry
                    label="Your name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={100}
                  />
                )}
                <Entry
                  label="Email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                />
                <Entry
                  label="Password"
                  name="password"
                  type="password"
                  minLength={register ? 12 : undefined}
                  maxLength={128}
                  placeholder={register ? "At least 12 characters" : undefined}
                  autoComplete={register ? "new-password" : "current-password"}
                />
                <Button
                  type="submit"
                  size="lg"
                  className="mt-2"
                  disabled={busy}
                >
                  {busy ? "Please wait…" : register ? "Continue" : "Sign in"}
                  <ArrowRight />
                </Button>
                {!register && (
                  <Button variant="ghost" type="button" onClick={demo}>
                    Explore a sample inbox
                  </Button>
                )}
              </form>
            )}
            {error && (
              <p role="alert" className="mt-4 text-ui text-destructive">
                {error}
              </p>
            )}
          </div>
          <footer className="flex items-center justify-between gap-2 border-t px-6 py-4 text-ui text-muted-foreground sm:px-10">
            <span className="truncate">
              {account
                ? account.email
                : register
                  ? "Already registered?"
                  : "New to Letterdesk?"}
            </span>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => void switchAccount()}
            >
              {account ? "Log out" : register ? "Sign in" : "Create account"}
            </Button>
          </footer>
        </section>
        <Preview
          name={name.trim()}
          team={mode === "create" ? team.trim() : ""}
        />
      </div>
    </main>
  );
}
