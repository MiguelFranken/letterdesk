# Letterdesk interface

## Screen inventory

The public homepage lives at `/`. The workspace gate at `/login` handles sign-in and onboarding. The authenticated mailbox lives at `/inbox` and stays mounted behind Settings. The sample inbox renders the same mailbox with in-memory content. Keep authentication, authorization and delivery in the existing server actions.

| Area           | States and interaction                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------- |
| Workspace gate | Password, signing in, invalid credentials, sample inbox, theme                                      |
| Mail list      | Search, selected row, no matches, empty inbox, refresh, manual sync, import and connection feedback |
| Conversation   | Chronological messages, sender and recipient, UTC date and time, previous and next, mobile back     |
| Composer       | Per-thread draft, empty, read-only configuration, busy, simulated send, actual reply                |
| Delivery       | Received, pending, sent, unconfirmed, reconnecting, idle and retry                                  |

## Design system boundaries

Import `@letterdesk/ui/theme.css` once. The entry point includes semantic tokens, shared focus and interaction defaults, and Tailwind sources for both component layers. Application layout dimensions and documentation theme mappings stay in web.

- Use `@letterdesk/ui/components/*` for individual controls and display primitives. Give icon actions a label. Avatars are decorative by default and accept a label when they convey information independently.
- Use `@letterdesk/ui/patterns/<area>/*` for composed behavior such as clipboard feedback, conversation presentation and the Markdown editor. Import individual modules so the editor stays out of consumers that only need a button. Existing flat import paths for moved components remain available.
- Keep provider-specific behavior, account state, mail delivery, resizing preferences, permissions and tool execution in the app. Pass display values, children, labels and callbacks into the UI package. Shared modules should be usable without Next.js, Eve or the database.
- Add a public import test in `packages/ui/tests` for a new pattern. Check accessible names, keyboard interaction, focus, pending and error behavior, narrow screens and both themes.

## Conventions

- Use the semantic palette in `packages/ui/src/theme.css`. The sidebar and reader share one edge-to-edge background. Align both toolbars over a continuous thin rule. Use a single vertical divider between visible panes and subtle horizontal rules under search and composer controls. Use elevated for inputs and the composer. Muted is hover and selected is a persistent selection. Use body for mail and muted-foreground for metadata. Preserve text or icons alongside state colors.
- Use Tailwind's 4px spacing scale. Toolbar is 48px, mailbox width scales from 19 to 24rem, reading measure caps at 48rem. At md the list and detail appear together. On smaller screens they occupy the same space in sequence.
- Reuse the Base UI button and input wrappers in `@letterdesk/ui/components`. Workspace owns branding and theme selection. Shared icon actions, avatars and timestamps live in the UI package. MailList owns search and row presentation. ConversationBar, History, Composer and EmptyConversation own the reader. apps/web/components/inbox/desk.tsx coordinates actions and drafts.
- Dark is the first-run theme. The theme button persists the choice in this browser. Respect reduced motion, avoid moving rows on hover and retain visible focus indicators. Slash focuses search outside text fields. Escape clears search. Back restores focus to the originating row. Enter in a reply inserts a newline.
- Test both themes with the sample inbox. Check narrow screens, long drafts, failed sends, keyboard-only navigation, and refresh while editing. Never send live mail for a visual check.

## Typography

Choose a role from `packages/ui/src/styles/typography.css` independently of the HTML heading level. Inter Variable is the default. Use JetBrains Mono for code, keyboard hints and positional counters. The sizes below assume a 16px root. Keep fields at least 16px on phones to avoid focus zoom.

| Tailwind class  | Size / line height | Use                                          |
| --------------- | ------------------ | -------------------------------------------- |
| `text-caption`  | 11 / 16            | Compact badge text and small initials        |
| `text-meta`     | 12 / 16            | Timestamps, supporting labels and status     |
| `text-ui`       | 13 / 20            | Controls, menu items and dense settings rows |
| `text-copy`     | 14 / 20            | Default application text                     |
| `text-reading`  | 15 / 24            | Messages, notes and reply prose              |
| `text-subject`  | 14 / 20            | Thread subjects, weight 600                  |
| `text-subtitle` | 16 / 24            | Card headings and empty states               |
| `text-section`  | 18 / 26            | Settings groups                              |
| `text-title`    | 20 / 28            | Standalone prompts and short page titles     |
| `text-page`     | 24 / 32            | Workspace page headings                      |
| `text-display`  | 30–36 / 1.2        | Public sections and onboarding               |
| `text-hero`     | 36–60 / 1.05       | Homepage headline and closing invitation     |

Heading roles include tracking and weight. Pair sizes with semantic colors such as `text-body` or `text-muted-foreground`. Register new sizes in the shared `cn` font-size group so changing color cannot remove the size. The UI theme tests check each role against the CSS source.

## Surfaces and motion

Use `menuPanel` and `menuItem` for Base UI menus, `shadow-popover` for floating controls, and `bg-overlay` with `shadow-dialog` for modals. Use the destructive button variant for removal actions and the success badge for completed work. Reserve `identity` for branding and active accents. Use `Skeleton` with the final content dimensions and provide a loading announcement on the enclosing region when appropriate.

Shared timing and easing live in `packages/ui/src/styles/motion.css`. Use `motion-safe:transition-colors` for controls, the quick duration for menus and the expand duration for collapsibles. State changes must still work with motion disabled. Define keyframes alongside their `--animate-*` theme token. Keep dynamic durations tied to the same value as their application timer. Inbox-specific pane transitions, container queries and scroll geometry live in `apps/web/app/inbox.css`.

## Conversation and triage

- Use the shadcn Message, Bubble and MessageScroller primitives for plain-text mail. Align incoming mail left and outgoing mail right. Keep sender, time and delivery labels readable independently of color.
- Keep the row selection and Settle action as sibling controls. Reveal the action on hover or keyboard focus and keep it available on touch devices. The reader toolbar offers the same action.
- Count active threads in Inbox. Keep Settled collapsed by default in a separate scrollable region. Reveal matching settled results during search and preserve the query when collapsing them.

Settings always opens over the inbox. In-app section changes keep the current conversation and browser history intact. A bookmark such as `/settings/channels` redirects to `/inbox` and opens that section once. Closing or refreshing returns to the inbox.
