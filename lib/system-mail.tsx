import React from "react";
import {
  Html,
  Head,
  Preview,
  Body,
  Container,
  Text,
  Heading,
  Button,
  render,
  toPlainText,
} from "react-email";
import { Resend } from "resend";
import { z } from "zod";

type Mail =
  | { kind: "verify"; token: string }
  | { kind: "invite"; code: string; team: string };
export async function renderMail(mail: Mail, base: string) {
  const verify = mail.kind === "verify";
  const url = new URL("/", base);
  url.hash = verify ? "verify=" + mail.token : "invite=" + mail.code;
  const subject = verify
    ? "Confirm your Letterdesk email"
    : "You’re invited to a Letterdesk team";
  const html = await render(
    <Html lang="en">
      <Head />
      <Preview>{subject}</Preview>
      <Body
        style={{
          backgroundColor: "#f5f6f7",
          fontFamily: "Arial, sans-serif",
          color: "#161719",
          padding: "32px 12px",
        }}
      >
        <Container
          style={{
            maxWidth: 480,
            padding: 28,
            borderRadius: 16,
            backgroundColor: "#ffffff",
          }}
        >
          <Text style={{ fontWeight: 600 }}>Letterdesk</Text>
          <Heading style={{ fontSize: 24 }}>
            {verify ? "Confirm your email" : "Join your team"}
          </Heading>
          <Text>
            {verify ? (
              "Confirm this address to finish setting up your account. This link expires in one hour."
            ) : (
              <>
                You’ve been invited to <strong>{mail.team}</strong>. Sign in or
                create an account with this email address to join the shared
                inbox. This invitation expires in 24 hours.
              </>
            )}
          </Text>
          <Button
            href={url.href}
            style={{
              backgroundColor: "#161719",
              color: "#ffffff",
              fontSize: 15,
              borderRadius: 8,
              padding: "12px 20px",
            }}
          >
            {verify ? "Confirm email" : "Review invitation"}
          </Button>
          {!verify && (
            <Text style={{ wordBreak: "break-all" }}>
              If you open Letterdesk in a different browser, choose Join team
              and paste this code: {mail.code}
            </Text>
          )}
          <Text style={{ fontSize: 13, color: "#575e69" }}>
            If you weren’t expecting this email, you can ignore it.
          </Text>
        </Container>
      </Body>
    </Html>,
  );
  return { subject, html, text: toPlainText(html) };
}
export async function sendMail(to: string, mail: Mail) {
  const from = z.email().parse(process.env.LETTERDESK_FROM);
  const apiKey = z.string().min(1).parse(process.env.RESEND_API_KEY);
  const content = await renderMail(mail, process.env.BETTER_AUTH_URL!);
  const { error } = await new Resend(apiKey).emails.send({
    ...content,
    to: z.email().parse(to),
    from: `Letterdesk <${from}>`,
  });
  if (error) throw Error("System email delivery failed");
}

// Customer replies retain the exact plain-text body and use the tenant's connector.
export function renderReply(body: string) {
  return render(
    <Html>
      <Body>
        <Text style={{ whiteSpace: "pre-wrap" }}>{body}</Text>
      </Body>
    </Html>,
  );
}
