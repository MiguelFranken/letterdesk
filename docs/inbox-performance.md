# Inbox performance review

## Local Chrome measurements

Compared with `15f1e8b`. The component benchmark used a production React bundle, application CSS, an 810 × 800 px history area and 3,000 synthetic messages ordered newest first. Messages alternated sent and received, with one to nine repetitions of a 39-character sentence. Each operation waited for two animation frames, then allowed 220 ms for layout to settle before counting articles. The harness counted calls to ChatEntry independently from mounted articles. The parent test reproduced Desk's changing draft callback before the fix and its stable callback afterwards.

| Action                            | Median before | Median after | Bubble renders before → after |
| --------------------------------- | ------------: | -----------: | ----------------------------: |
| Open conversation                 |        184 ms |        48 ms |                    3,000 → 13 |
| Parent update with identical mail |         64 ms |        20 ms |                     3,000 → 0 |
| Add draft                         |        110 ms |        28 ms |                     3,000 → 0 |
| Append reply                      |         86 ms |        62 ms |                     3,001 → 1 |

Three runs per version. These times include frame scheduling and exclude network, database and hydration. At rest, 12 message articles remained mounted. A separate 50,000-message trial also mounted 12 initially and reached both ends. The 60-entry cutoff keeps native DOM search and selection for short threads. Longer threads mount visible messages and notes plus six neighbors per side. The editable suggestion stays mounted independently.

After resizing to 540 px wide, scrolling up 70 px for 120 frames mounted 32 new bubbles, with no sampled blank frames. Median p95 frame interval was 33.8 ms before and 33.4 ms after. There was no meaningful improvement in scroll cadence on this machine. The main gains were opening and updating long conversations.

## Other interactions

- In the local Next production build, exercised sample inbox search, thread selection, simulated send, note creation, agent opening and mobile back navigation at 390 px. No customer data or delivery required.
- Twelve hover changes used 1 ms of layout in Chrome. Inbox hover uses CSS. Keeping the timestamp space reserved avoids changing the sender width on hover.
- Twenty drag steps on each side produced 20 layouts per pane, totaling 8 ms left and 6 ms right. Resizing reflows text. The observer reads the delivered border box and only updates React bounds when values change.
- The composer keeps drafts locally. Agent typing tracks only whether submission is possible. Streaming publishes at most one interim update per animation frame and respects scrolling away from the bottom. A separate synthetic stream verified two thinking phases around an operator update, a completed MCP lookup and the final editable card.
- Settings search is scoped to the small navigation list. Settings forms use per-form state and autosave subscriptions. The public welcome, documentation, OAuth and settings routes were reviewed structurally, without authenticated per-route timing measurements.

## Agent latency

Over three days before release, 19 successful production draft invocations had median duration 8,748 ms. This includes mixed tasks and is distinct from time to first text. The 28 Eve session end requests took a median 1,483 ms. The route now schedules cleanup with Vercel waitUntil after validating the result. Sessions waiting for approval remain open.

Every pill and follow-up goes through Eve. Opening an authenticated sidebar requests an idle session. It starts the workflow and inbox without sending a message, allocating a sandbox or invoking the model. The first send uses a sealed 90-second ticket scoped to user, team, tenant, thread, connector versions, zone and draft presence. Unready or mismatched tickets use ordinary session creation. Subsequent requests retain the existing four-turn history policy and fresh context. Team memory loads in parallel with the database snapshot.

A local Eve dev server using a synthetic voucher exchange and the real generation model returned valid summaries in four trials. Measured from send to first text, two ordinary turns took 837 and 632 ms. Two prewarmed turns took 841 and 696 ms, with 1.2 seconds of idle time before send. The sample shows no consistent local latency win. In production, the old session creation endpoint took a median 1,591 ms on 18 prewarmed function invocations and 545 ms on 10 hot invocations. Function start type describes the Vercel function, independently of Eve session prewarming. The available production metrics did not isolate sandbox startup.

Run `pnpm eval eve` with local Gateway credentials for the paid channel comparison. Stop any existing Eve dev server for the checkout first. Run `pnpm --filter @letterdesk/web run test:agent` for the separate prompt and model evaluations. Compare production stream timings by the prewarmed flag. Setup includes authorization and Eve admission. First text measures the first nonempty server delta. Neither includes network transit to the browser.

## Automatic draft startup

Instagram uses the existing two-second grouping window to prepare an idle Eve session in the background after workflow dispatch. The workflow never waits for preparation. The database accepts an idle session only while its run is queued and has no other session. A claim, superseding message or duplicate registration that wins the race causes the unused session to be retired. Each run checks current settings, ownership and the unanswered message before sending. The first message supplies fresh connector permissions. Prepared handles expire for reuse after 90 seconds.

Email goes straight to generation because there is no grouping window. Both paths retire sessions with `waitUntil` so suggestions can be saved while cleanup runs. Successful turns log `Automatic draft timing` with `channel`, `prewarmed`, `admissionMs` and `totalMs`. The timer runs from the first send until the validated model result. It excludes queueing, preparation, final database writes and browser rendering.

Run `pnpm --filter @letterdesk/web run eval eve -t "automatic draft"` for two paid synthetic turns with the local Eve server. One local comparison took 70 ms for ordinary admission and 14 ms with preparation. The corresponding completed replies took 1,187 ms and 1,025 ms from send. Both addressed the two voucher questions. A single pair cannot establish a typical production improvement. Compare production timings within Instagram, since email has no warm-up window.

## Remaining limits

The server snapshot, grouping and full-text search still scale with mailbox size. The thread list also keeps a row for each matched conversation. Virtualization limits bubble DOM work, while browser scroll height, client memory and offscreen browser find remain finite. Server-side pagination would need coordinated changes to search, settlement and the inbox snapshot.
