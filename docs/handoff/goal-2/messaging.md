# Live messaging · Goal 2

[PR #8](https://github.com/gaganaweerakoon/duet/pull/8) targets `development` and depends on [PR #5](https://github.com/gaganaweerakoon/duet/pull/5). The assigned branch is `goal-2/messaging` for `pricklyDev`.

- Verified source revision `a4d54243699871e800f083fe0eb22b32f2541b1c`
- Base revision `33cc12e8d27c84ddeea5024f9bc7b7b7dc1d0ee1`
- Review with `git diff origin/goal-2/base...HEAD`. The only changes are in `src/live/Live.tsx`, `src/live/messages/`, `tests/goal-2/messaging/` and this handoff. No dependency, base test or shared API changes.

## Two Android phones

Use test content in current Chrome on the same trusted Wi-Fi with direct client access. Load the same build over HTTPS on both phones. For desktop reproduction, two independent browser profiles can use the same localhost preview. Keep invitation and answer codes private. They contain network details.

1. Open **Menu → Live chat** on both. On A tap **Create invite**. On B use **Join with code**, paste A’s entire invitation, then **Create answer**. Paste B’s response into **Answer code** on A and tap **Connect**. Check both headers for **Connected · Direct**.
2. Type and send on both at once. Compare order. Open the three-dot tools menu beside the composer on B and send from A. Expect **Delivered** on A. Close the menu with the message in view and check for **Read**. Repeat with B scrolled away from the bottom, then tap **Latest messages**.
3. Tap a bubble for actions. Reply on B, react on both, edit the original on A and inspect the updated quote. Pin on B, jump from the pin on A, then try **Search live chat** from tools. Delete the original on A. Inspect both copies, the pin and quote. The receiver cannot edit or delete the sender’s message.
4. Type a draft and choose **Schedule message** from tools. Pick a future local time and use **Schedule send**. Cancel one item through **Outbox**. Leave another due shortly with both chats open. Only the second should arrive. For a write failure, check **Outbox → Retry now** after restoring connectivity. A long outage can end this direct session.
5. For recovery, on A choose **Local history → Save this session locally** from tools. Schedule another text, wait for saving to finish and reload before the deadline. Reopen Live chat and look under **Local history**. After the deadline, the item should show **Due**. Pair again. The fresh log should be empty.
6. On A enable saving for this new session. Tap **Saved sends → Review saved send**. Verify the recipient privately before choosing **Confirm recipient and request**. B can decline. Check that nothing arrived, then repeat and choose **Accept saved send** on B after privately confirming the sender. Only the approved text should arrive. Check **Local history → Clear live data → Confirm clear**, then reload and check again.
7. Try a call with both users’ permission. End it, check device indicators, send again and leave the chat on one phone. Check the other phone disconnects. No messaging action needs microphone or camera permission.

## Delivery and recovery rules

- The default conversation with Mira stays separate. Live chat starts with no saving on every connection. Pairing, typing, calls and both optional feature panel slots retain the base contract. The unmodified pairing screen describes the default ephemeral mode.
- Ordered, negotiated channel 2 (`duet-messages-v1`) exchanges version 1 hello frames with a random ID and echo. Unsupported peers retain basic text, typing, acknowledgments and calls on channel 0. A queued message keeps its original channel. A basic message already sent cannot be resumed over the extension.
- A logical clock and stable random ID order simultaneous posts. Edits, the shared pin and each person’s reaction resolve independently by the same ordering. Only the sender can edit or delete. A tombstone drops the text, reactions, pending changes and pin target. Quoted replies refer to IDs. HTTP(S) links require user activation and have no preview requests.
- Queued items have yet to reach a writable channel. **Sent** means the browser accepted a write. **Delivered** requires a peer acknowledgment. **Read** requires a visible, focused conversation with the message in view and uncovered. A read arriving first also establishes delivery. Neither receipt guarantees a durable copy or human attention.
- The five acknowledgment timeouts are 0.8, 1.6, 3.2, 6.4 and 8 seconds. Five attempts end in a visible failure. Offline waits do not spend attempts. Retry reuses the operation ID. Cancel removes an unsent item. Stopping retries cannot recall an in-flight copy. The current composer text remains available for copying after an unexpected disconnect until restarting or leaving. Drafts are kept in memory.
- Opt-in IndexedDB storage is local and unencrypted. A revision check blocks stale tabs from overwriting a newer save or clear. A storage error leaves direct chat usable. Wait for saving to finish before leaving. Browser eviction, write failure or abrupt closure can lose unsaved changes.
- A previous send stays locked until both people approve that one item in the new session. The request contains a fresh ID without text, quotes or archive data. It can be withdrawn and expires after 60 seconds. The approved text retains its ID and original deadline. If the recipient kept the same message after an acknowledgment was lost, the sender sees **Delivered previously**. If that copy is gone, a retry may deliver again. Prior edits, deletions, reactions and pins cannot be replayed against a different session.
- Limits are 4,000 UTF-16 code units per text, 25,000 encoded bytes per extension frame, 500 message rows, 32 pending operations, 4,096 received operation IDs and 128 distinct consent requests per connection. Saved threads share the row and queue limits. Backpressure pauses extension writes above 256,000 buffered bytes. Leaving closes channel 2 and releases listeners, observers, deadlines and consent state.

## Verification

Run with port 3000 free. Playwright serves the production build. The checks used Node 24.22.3, Playwright 1.66.1 and bundled Chromium 161.0.8219.4 on Linux.

```sh
npm ci
npx playwright install chromium
npm run build
npm test -- tests/live
npm test -- tests/goal-2/messaging
npm test
```

| Check | Observed result |
| --- | --- |
| Base revision `33cc12e` | Build passed. All 3 existing Live tests passed in bundled Chromium. |
| Production build at `a4d5424` | TypeScript and Vite passed. Vite retained its large chunk warning. The main bundle measured 560.55 kB minified, 177.19 kB gzip. |
| Existing Live checks on this branch | 3/3 passed, including generated audio and video over WebRTC, track cleanup, invalid pairing codes and recovery when no local route is available. |
| Focused tests | 18 passed in 1.5 minutes. |
| Complete Playwright run | 91 passed in 5.7 minutes. No failures or skips. |
| Extra checks | Scoped Prettier check, strict standalone TypeScript check for messaging tests and `git diff --check` passed. |

**Environment issue reproduced on the untouched base.** With the system Chromium 156 override, the existing two-device test timed out waiting for a code because the browser supplied no usable local ICE candidate. Two of the three Live tests passed in that configuration. Removing the override and using Playwright’s bundled Chromium resolved it. The passing run used the existing tests and direct WebRTC without special network flags.

**Automated coverage.** The new tests pair isolated browser contexts via the manual code flow and send through native WebRTC. The mobile viewports include 390 × 844 and 320 × 640. The focus test runs full Chromium with focus emulation disabled and checks actual tab focus before and after switching. Fault tests hold, reorder or fail selected writes, advance deadlines, toggle the browser offline and inject IndexedDB failures. They do not manufacture successful deliveries.

- `live.spec.ts` checks simultaneous ordering, shared actions and quotes, reversed receipts and edits, duplicate posts, concurrent pins, visibility gating, unauthorized and malformed operations, tombstones, link safety, length limits and basic-only fallback.
- `focus.spec.ts` checks two unread deliveries while another tab has focus, then two reads on refocus.
- `recovery.spec.ts` checks overdue sends and explicit consent after reload, rejection and withdrawal, a late approval from a third context, duplicate suppression after a lost acknowledgment and reload, reconnect, backoff, retries, cancellation, draft recovery, queue capacity, storage failure, corruption and conflicting clears.

**Additional checks outside the suite.** Paired separate production builds of this branch and untouched `33cc12e` on loopback. In both directions typing appeared, one copy arrived and the sender saw **Delivered**. Scheduling was disabled on the extended peer. With two updated peers, denying camera and microphone access prevented both call types from ringing while text and acknowledgments still worked in both directions. Reviewed replies, pins, reactions, receipts and the local history sheet at 320 × 640.

**Limits of the evidence.** No physical Android phones were tested. The base media test uses generated audio and video tracks over a real connection. This branch has no identity service, background worker for delivery, server mailbox, push, TURN relay or guaranteed reconnect. Browser suspension can delay a deadline. Both devices need a direct route and an open session. Clearing removes local Live data only. No deployment or cross-branch integration was performed.
