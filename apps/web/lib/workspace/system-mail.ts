import { Resend } from "resend";
import { z } from "zod";

import { authUrl } from "@/lib/api/origin";
import { renderMail } from "@letterdesk/emails";
import type { Mail } from "@letterdesk/emails";

export async function sendMail(to: string, mail: Mail) {
  const from = z.email().parse(process.env.LETTERDESK_FROM);
  const apiKey = z.string().min(1).parse(process.env.RESEND_API_KEY);
  const content = await renderMail(mail, authUrl());
  const { error } = await new Resend(apiKey).emails.send({
    ...content,
    to: z.email().parse(to),
    from: `Letterdesk <${from}>`,
  });

  if (error) {
    throw Error("System email delivery failed");
  }
}
