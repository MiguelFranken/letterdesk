# Letterdesk sign-in navigation tests

From `apps/web`, run `pnpm exec playwright install chromium --only-shell` once,
then `pnpm test:instant`. Playwright builds the current checkout and starts
that build on 127.0.0.1 port 39609. Stop any previous server on that port.
The suite never reuses a running server. Rebuild after every change.

The test server sets `LETTERDESK_INSTANT_TEST=1` for both build and start.
Vercel deployments ignore the flag. Keep this local build separate from
deployment artifacts. The suite sets empty auth and database variables to
exercise the signed-out preview path in a fresh Chromium context. The Eve
origin points to an unused loopback port because these tests never send
messages or use an agent.

Direct visits to `/login` at desktop and mobile widths must
show the login header while Next.js holds request-time content. The Open
your inbox heading must appear only after release. If the heading appears
early, check the testing flag and rebuild. A signed-in member redirects to
`/inbox` and needs a separate authenticated test environment.

The homepage Get started link is an interaction check. It covers entering
and leaving the sample inbox after navigation, without pausing the session.
