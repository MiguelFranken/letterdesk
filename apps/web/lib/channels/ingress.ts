import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { inbound } from "../inbox/validation";
import { legacyTenant, readChannel, resendAdapter } from "./resend";
import type { Config } from "./resend";

export async function receiver(req: Request, mode: "bridge" | "webhook") {
  const id = new URL(req.url).searchParams.get("workspace") ?? legacyTenant;
  if (!z.uuid().safeParse(id).success) {
    return null;
  }

  const channel = await readChannel(id).catch((error: unknown) => {
    if (error instanceof Error && error.name === "WorkspaceUnavailable") {
      return null;
    }

    throw error;
  });

  if (!channel?.enabled || channel.config.mode !== mode) {
    return null;
  }

  return { tenant: id, version: channel.version, config: channel.config };
}

export async function verifyBridge(request: Request, config: Config) {
  const time = request.headers.get("x-bridge-time") ?? "";
  const signature = request.headers.get("x-bridge-signature") ?? "";
  if (
    !/^\d{13}$/.test(time) ||
    Math.abs(Date.now() - Number(time)) > 300_000 ||
    !/^[a-f0-9]{64}$/.test(signature)
  ) {
    return 401;
  }

  const raw = await request.text();
  const digest = createHmac("sha256", config.secret)
    .update(time + "." + raw)
    .digest();

  if (!timingSafeEqual(digest, Buffer.from(signature, "hex"))) {
    return 401;
  }

  try {
    const parsed = inbound.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return 422;
    }

    return config.address === parsed.data.recipient ? parsed.data : 403;
  } catch {
    return 422;
  }
}

export async function verifyEvent(request: Request, config: Config) {
  return resendAdapter.client(config).webhooks.verify({
    payload: await request.text(),
    headers: {
      id: request.headers.get("svix-id") ?? "",
      timestamp: request.headers.get("svix-timestamp") ?? "",
      signature: request.headers.get("svix-signature") ?? "",
    },
    webhookSecret: config.secret,
  });
}
