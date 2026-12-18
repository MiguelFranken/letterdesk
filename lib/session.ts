import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
function sign(value: string) {
  return createHmac("sha256", process.env.INBOX_PASSWORD!)
    .update(value)
    .digest("hex");
}
export async function authenticated() {
  if (!process.env.INBOX_PASSWORD) return false;
  const [expiry, signature] = (
    (await cookies()).get("session")?.value ?? ""
  ).split(".");
  return Number(expiry) > Date.now() && signature === sign(expiry);
}
export async function login(password: string) {
  if (
    !process.env.INBOX_PASSWORD ||
    !timingSafeEqual(
      Buffer.from(sign(password)),
      Buffer.from(sign(process.env.INBOX_PASSWORD)),
    )
  )
    return false;
  const expiry = String(Date.now() + 43200000);
  (await cookies()).set("session", expiry + "." + sign(expiry), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 43200,
  });
  return true;
}
