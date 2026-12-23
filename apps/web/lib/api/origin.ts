// A deployment without auth secrets can serve public schemas, never live inbox data.
export function apiOrigin() {
  if (process.env.BETTER_AUTH_URL)
    return new URL(process.env.BETTER_AUTH_URL).origin;

  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL)
    return "https://" + process.env.VERCEL_URL;

  throw Error("Missing Letterdesk origin");
}

export function unconfiguredPreview() {
  return (
    process.env.VERCEL_ENV === "preview" &&
    (!process.env.BETTER_AUTH_URL ||
      !process.env.BETTER_AUTH_SECRET ||
      !process.env.LETTERDESK_DATABASE_URL)
  );
}
