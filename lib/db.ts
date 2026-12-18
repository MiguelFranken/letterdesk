import { neon } from "@neondatabase/serverless";
import { Resend } from "resend";
export function db() {
  return neon(process.env.DATABASE_URL!);
}
export function mail() {
  return new Resend(process.env.RESEND_API_KEY);
}
