import { drizzle } from "drizzle-orm/neon-http";
import { Resend } from "resend";
import { z } from "zod";
export function db() {
  return drizzle(
    z.url({ protocol: /^postgres(ql)?$/ }).parse(process.env.DATABASE_URL),
  );
}
export function mail() {
  return new Resend(z.string().min(1).parse(process.env.RESEND_API_KEY));
}
