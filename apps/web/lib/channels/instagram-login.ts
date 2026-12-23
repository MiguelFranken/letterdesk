import { randomBytes } from "node:crypto";

import { z } from "zod";

import { authUrl } from "../api/origin";
import { seal, unseal } from "../workspace/vault";
import { connect, exchange, instagram } from "./instagram";

type Owner = { tenant: string; userId: string; owner: boolean };

export const loginCookie = "instagram-login";
export const callbackPath = "/api/instagram/callback";
export const settingsPath = "/settings/channels?channel=instagram";
export const lifetime = 600;

export function available() {
  return Boolean(
    process.env.META_APP_ID &&
    process.env.META_APP_SECRET &&
    process.env.META_LOGIN_CONFIG_ID &&
    process.env.META_VERIFY_TOKEN,
  );
}

function callback() {
  return new URL(callbackPath, authUrl()).href;
}

export async function beginLogin(who: Owner) {
  if (!who.owner || !available()) {
    throw Error("Instagram unavailable");
  }

  const current = await instagram.readChannel(who.tenant);
  const state = randomBytes(32).toString("base64url");
  const cookie = seal(who.tenant, "instagram-login:" + who.userId, {
    state,
    expires: Date.now() + lifetime * 1000,
    version: current?.version ?? null,
  });

  const url = new URL("https://www.facebook.com/dialog/oauth");
  url.search = new URLSearchParams({
    client_id: z.string().parse(process.env.META_APP_ID),
    config_id: z.string().parse(process.env.META_LOGIN_CONFIG_ID),
    redirect_uri: callback(),
    display: "popup",
    override_default_response_type: "true",
    prompt: "login",
    response_type: "code",
    state,
  }).toString();

  return { cookie, url: url.href };
}

export async function finishLogin(
  who: Owner,
  cookie: string,
  params: URLSearchParams,
) {
  if (!who.owner || !available() || params.getAll("state").length !== 1) {
    return "failed";
  }

  const login = z
    .object({
      state: z.string(),
      expires: z.number(),
      version: z.uuid().nullable(),
    })
    .parse(unseal(who.tenant, "instagram-login:" + who.userId, cookie));

  if (login.state !== params.get("state") || login.expires <= Date.now()) {
    return "failed";
  }

  if (params.has("error")) {
    return "cancelled";
  }

  const code = params.get("code");
  if (!code || params.getAll("code").length !== 1) {
    return "failed";
  }

  const config = await exchange(code, callback());
  if (!config) {
    return "selection";
  }

  return (await connect(who.tenant, login.version, config))
    ? "connected"
    : "changed";
}
