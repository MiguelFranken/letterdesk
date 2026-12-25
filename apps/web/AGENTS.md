<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Web routes

Keep `app/` for Next.js route files, metadata and global styles. Group pages by audience in `(marketing)`, `(auth)`, `(workspace)` and `(docs)`. Keep UI under `components/`, hooks under `hooks/`, server actions under `actions/` and shared logic under `lib/`. Avoid underscore-prefixed feature folders.

Open Settings with `useSettings()` in the mounted inbox. Keep section reads on the session RPC router and authorize every read and write on the server. Keep public metadata and the sitemap in sync when adding public pages.
