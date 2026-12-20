import { auth } from "@/lib/session";
// Enable only the flows the workspace exposes. Provision accounts off-line.
export async function POST(request: Request) {
  const url = new URL(request.url);
  if (
    ![
      "/api/auth/sign-in/email",
      "/api/auth/sign-out",
      "/api/auth/change-password",
    ].includes(url.pathname)
  )
    return new Response(null, { status: 404 });
  if (
    request.headers.get("origin") !==
    new URL(process.env.BETTER_AUTH_URL!).origin
  )
    return new Response(null, { status: 403 });
  return auth().handler(request);
}
