# Duet Goal 1 · Messaging

**pricklyDev** · `agent/messaging` → `development` · [PR #1](https://github.com/gaganaweerakoon/duet/pull/1)

## Acceptance walkthrough

- [x] In Menu, enable **Simulate offline**. Swipe the beach photo or use its options to reply. Type a draft and reload. Send it, reload again and reconnect twice. The same quoted message advances from queued through sent and delivered to read.
- [x] Hold Send or tap the clock, schedule a message, leave the page and return after its due time. Confirm one copy in chat and an empty schedule. An offline deadline waits for reconnect. Test cancellation and reset separately.
- [x] Scroll vertically over a photo, hold it for actions and react. Remove the reaction and use Undo. Pin a text, reply to it, jump through its quote, edit it, then delete the original. The quote changes to “Message removed”.
- [x] While drafting a reply, start editing another message. Reload and cancel or save. The earlier draft and quote return. Shift+Enter inserts a line in the composer. Ctrl+Enter sends. Enter or Space on a bubble opens actions.
- [x] Send “Hello”, scroll back, open a photo and use browser Back. The reading position stays put as the sample reply arrives. Tap the count to reach the first unread message or the arrow for the latest.
- [x] Try sample audio, a circular clip, a drawing, a song, a call summary, a download and view-once media. Check the local recording indicator, missing and unsupported files, long links and storage failures. Settings can turn off simulated replies.

## Phone captures

These are reduced-motion Chromium captures with bundled samples and a controlled local clock. Width and height are CSS pixels. The PNGs use 2× resolution.

| [Conversation · 360×760](conversation.png) | [Reply · 390×844](reply.png) | [Queued after reload · 320×640](queued.png) |
| --- | --- | --- |
| ![Light chat with the beach photo](conversation.png) | ![Draft quoting the beach photo while offline](reply.png) | ![Single outgoing quote with a queue clock](queued.png) |

| [Reconnected · 390×844](delivered.png) | [Unread · 390×844](unread.png) |
| --- | --- |
| ![Dark chat with a read receipt and sample response](delivered.png) | ![New message count while reading older messages](unread.png) |

## Verification

Node 24.22.3, npm 11.19.1, Playwright 1.66.1 and Chromium 156.0.8078.79. Each Playwright invocation starts a production preview on the free loopback port 3000.

```sh
npm ci
npm run build
export DUET_CHROME="$(command -v chromium)"
npm test -- tests/messaging
npm test
git diff --check origin/development...HEAD
git diff --name-only origin/development...HEAD
git status --short
```

At baseline `7b226b0`, the build passed and 5 of 6 shared tests passed. The first tap after a swipe sometimes produced pointer events without a click. The touch handler now processes the release once. Shared tests are unchanged.

The production build passed. Messaging passed 19/19 in 1.4 minutes, and the full suite passed 25/25 in 1.9 minutes. The diff check was clean and changes stayed within Messaging paths.

With 5,000 generated text messages, 180 rows were mounted. Filling a draft, jumping to item 23 and verifying visibility took 512 ms in the role run and 284 ms in the full run, including automation overhead. Paging preserved the visible row and the draft. The fixture exists only in the test browser. Checks included a 390×400 keyboard-sized viewport and 760×360 landscape.

## Integration and limits

- The app keeps the existing context methods, route payloads, CSS hooks, `duet-v1` key and `blob-` file keys. Optional fields store the current quote, edit, previous draft, pending response and send time. No migration or sibling code is required.
- Use `jump(id)` for search, media and pins. The mounted chat handles the internal `duet-jump` event and pages in older targets. Direct DOM lookup only covers mounted rows. Use `selectEdit(id)` before replacing the draft. The existing UI actions already do this.
- Receipts, presence, offline mode and replies are local simulations. A burst gets one sample response to the latest eligible send. Audio uses the bundled shore clip. Delivery runs in an open page or reconciles on return. Concurrent tabs can overwrite each other. Storage failures can leave changes session-only.
- View once illustrates a transition without a security guarantee. External links require a deliberate click. The tests use Chromium touch emulation and synthetic media. Physical Android keyboards, device codecs and hardware permissions remain unverified.
