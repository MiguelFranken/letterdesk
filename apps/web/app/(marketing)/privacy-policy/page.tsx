import Link from "next/link";

import { Brand, ThemeToggle } from "@/components/workspace/controls";
import { publicRobots } from "@/lib/site";

export const metadata = {
  robots: publicRobots,
  title: "Privacy policy · Letterdesk",
  description:
    "How Fluid Bodies handles Instagram messages, email and workspace data in Letterdesk, and how to request deletion.",
};

function Contact() {
  return <a href="mailto:hello@fluid-bodies.com">hello@fluid-bodies.com</a>;
}

const sections = [
  {
    id: "controller",
    title: "Who is responsible",
    body: (
      <>
        <p>
          We are Franken &amp; Thenhausen GbR, trading as Fluid Bodies. We
          operate Letterdesk and are responsible for the personal data we
          process when you contact Fluid Bodies or use our service.
        </p>
        <address className="not-italic">
          Franken &amp; Thenhausen GbR
          <br />
          Miguel Franken and Luna Thenhausen
          <br />
          Vogelsanger Straße 197c
          <br />
          50825 Cologne, NRW, Germany
          <br />
          <Contact />
        </address>
        <p>
          If you contacted another organisation using Letterdesk, that
          organisation decides how to handle your correspondence. Please contact
          it directly about your data. We can help route your request if you are
          unsure.
        </p>
      </>
    ),
  },
  {
    id: "instagram",
    title: "Instagram direct messages",
    body: (
      <>
        <p>
          When you send a direct message to a connected professional account,
          Meta sends Letterdesk the message text, time, message ID, account ID
          and an identifier for the sender. We also request your Instagram
          username and profile picture so inbox members can identify you. We
          cache your username and the picture link in the workspace. Opening the
          inbox can load your picture from Meta. We use these details to group
          the conversation, prevent duplicates and deliver replies through Meta.
          Attachments appear as a notice in the inbox. Letterdesk does not
          download the media or import the account’s entire chat history.
        </p>
        <p>
          A workspace owner connects an account through Meta’s login screen. We
          request basic Instagram profile and messaging permissions. For
          accounts linked to a Facebook Page, we may also request access to the
          list of Pages you manage so you can select the linked Page during
          setup. Letterdesk does not import Facebook Page messages. We store the
          selected username and account ID, and encrypt the access token. We use
          it to subscribe to messages and send replies. We do not ask for your
          Instagram password.
        </p>
        <p>
          Owners can disconnect under Settings → Channels → Instagram. This
          removes the local token and stops new imports and replies. You can
          also remove Letterdesk in Meta’s business integration settings.
          Disconnecting or deleting a message on Instagram does not erase copies
          already in Letterdesk. <a href="#deletion">Request deletion</a> if you
          want us to remove them.
        </p>
      </>
    ),
  },
  {
    id: "inbox",
    title: "Email and workspace information",
    body: (
      <>
        <p>
          For email, we receive sender and recipient addresses, subjects,
          message text, timestamps and identifiers used for delivery and
          threading. Members with inbox access can read conversations, reply,
          add internal notes and mark conversations as settled. Team members may
          also work with shared drafts and writing instructions.
        </p>
        <p>
          For workspace members, we process names, email addresses, password
          hashes, verification and invitation records, roles, session details
          and integration settings to manage access. We use technical records
          such as IP addresses, browser details, request times and delivery
          errors to secure and troubleshoot the service.
        </p>
        <p>
          We use cookies for sign-in and to verify the return from Meta. Browser
          storage remembers display preferences and helps you accept workspace
          invitations. Meta controls cookies on its own login pages.
        </p>
      </>
    ),
  },
  {
    id: "ai",
    title: "AI assistance and connected tools",
    body: (
      <>
        <p>
          Depending on workspace settings, AI services may process message text,
          subjects, delivery status and conversation history to suggest replies,
          assign topics and priorities or mark a conversation as settled. A team
          member can review and reopen a conversation. Creating a draft does not
          send it.
        </p>
        <p>
          When team memory is enabled, the service may compare a draft with the
          sent reply and save writing guidance for future replies. A connected
          tool may receive relevant parts of a request to look up information.
          Authorised API clients can read messages, create drafts or send
          replies within the permissions granted to them.
        </p>
      </>
    ),
  },
  {
    id: "purposes",
    title: "Why we process personal data",
    body: (
      <>
        <p>
          We process data to take steps you request before a contract and to
          perform contracts, such as answering questions about your booking
          (Article 6(1)(b) GDPR). Where the law requires us to keep business
          records, we rely on Article 6(1)(c) GDPR.
        </p>
        <p>
          For general enquiries, team coordination, AI-assisted inbox
          management, security and error diagnosis, we rely on our legitimate
          interests in providing timely, consistent support and operating a
          reliable service (Article 6(1)(f) GDPR). We weigh these interests
          against your rights. Where we ask for consent, you can withdraw it at
          any time without affecting earlier lawful processing (Article 6(1)(a)
          GDPR).
        </p>
        <p>
          You choose what to include in a message. Without contact details and
          the information relevant to your request, we may be unable to respond.
          Please avoid sending sensitive details that we do not need.
        </p>
      </>
    ),
  },
  {
    id: "providers",
    title: "Service providers and international transfers",
    body: (
      <>
        <p>
          Vercel hosts the app, runs background tasks and provides storage and
          the AI Gateway. Neon hosts the database. Upstash carries hashed inbox
          notifications. Resend handles email. Meta handles Instagram login,
          messaging and delivery. AI providers used through the gateway include
          OpenAI and TypeSafe AI. The providers involved depend on which
          features your workspace uses.
        </p>
        <p>
          Providers may process data outside the European Economic Area,
          including in the United States. Where required, transfers must be
          covered by an adequacy decision or appropriate safeguards such as the
          European Commission’s standard contractual clauses. Contact us for
          details about a specific transfer or a copy of the applicable
          safeguards. Meta also processes information under its own{" "}
          <a href="https://www.facebook.com/privacy/policy/">privacy policy</a>.
        </p>
      </>
    ),
  },
  {
    id: "retention",
    title: "How long we keep data",
    body: (
      <>
        <p>
          We keep correspondence while needed to handle your request, follow up
          on it, meet record-keeping duties or address potential claims.
          Settling a conversation changes its status. It does not automatically
          delete it. Drafts and related notes stay with the workspace until
          removed or no longer needed. Disabling a channel stops its use and can
          leave saved credentials available for reconnection.
        </p>
        <p>
          We retain a limited security history for 365 days to investigate
          access changes, misuse and deletion requests. It uses pseudonymous
          references and excludes message text. We keep limited identifiers to
          prevent deleted data from returning through retries. Logs, background
          tasks and backup copies expire separately under provider schedules.
        </p>
        <p>
          The temporary Instagram login cookie expires after ten minutes or is
          cleared on return. Connection credentials are needed while a channel
          is active. If you revoke access outside Letterdesk, please also
          disconnect the channel in Letterdesk.
        </p>
      </>
    ),
  },
  {
    id: "deletion",
    title: "Request deletion or exercise your rights",
    body: (
      <>
        <p>
          Owners can request deletion of the entire workspace in Settings → Data
          &amp; Privacy after a fresh sign-in. This blocks access while we
          remove active copies. Original email and Instagram messages at the
          providers are unaffected. For individual conversations, disconnected
          accounts or help with deletion, use the contact below.
        </p>
        <p>
          Email <Contact /> with the subject “Letterdesk data deletion”. Tell us
          which Instagram username or email address you used, which account you
          contacted and roughly when. You do not need a Letterdesk account.
          Please do not send a password or access token.
        </p>
        <p>
          We may ask for enough information to verify your identity. We will
          check the relevant conversations and associated records, remove data
          where required and explain any legal reason for keeping it. We
          normally respond within one month. If we need more time, we will
          explain why within that month.
        </p>
        <p>
          You can also ask to access or correct your data, restrict processing,
          receive a portable copy where applicable, or object to processing
          based on legitimate interests for reasons relating to your situation.
          You may lodge a complaint with a supervisory authority, including the{" "}
          <a href="https://www.ldi.nrw.de/">
            data protection authority in North Rhine-Westphalia
          </a>
          .
        </p>
      </>
    ),
  },
];

export default function PrivacyPolicy() {
  return (
    <main className="mx-auto max-w-5xl px-6 pb-20 sm:px-10">
      <header className="flex items-center justify-between border-b py-5">
        <Link href="/">
          <Brand />
        </Link>
        <ThemeToggle />
      </header>
      <div className="mt-12 grid items-start gap-10 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-16">
        <nav
          aria-label="On this page"
          className="hidden gap-3 text-ui md:sticky md:top-8 md:grid"
        >
          <h2 className="font-medium">On this page</h2>
          {sections.map(({ id, title }) => (
            <a
              key={id}
              href={"#" + id}
              className="text-muted-foreground hover:text-foreground"
            >
              {title}
            </a>
          ))}
        </nav>
        <article className="min-w-0 space-y-10 text-base leading-7 [&_a]:underline [&_a]:underline-offset-4">
          <header className="space-y-4">
            <p className="text-ui text-muted-foreground">
              Last updated 27 December 2026
            </p>
            <h1 className="text-display">Privacy policy</h1>
            <p>
              Letterdesk is a shared inbox for email and Instagram direct
              messages. This page explains who sees your messages and how to{" "}
              <a href="#deletion">ask us to delete your data</a>.
            </p>
          </header>
          {sections.map(({ id, title, body }) => (
            <section
              key={id}
              id={id}
              className="scroll-mt-8 space-y-4 border-t pt-7"
            >
              <h2 className="text-title">{title}</h2>
              {body}
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
