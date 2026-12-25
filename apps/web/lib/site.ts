export const production = process.env.VERCEL_ENV === "production";
export const publicRobots = { index: production, follow: production };
export const siteOrigin =
  process.env.BETTER_AUTH_URL ?? "https://letterdesk-eight.vercel.app";
