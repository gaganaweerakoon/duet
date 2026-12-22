# Duet Stage 3 • Android UI handoff

[Comparison PR #12](https://github.com/gaganaweerakoon/duet/pull/12) tracks `goal-3/ui` against `goal-3/base`. The pairing workspace owns the combined candidate and release. The UI checkout alone can show onboarding and run entry tests. It has no transport, so it explicitly disables pairing. Use all four workspaces to exercise the product.

## What ships

- The entry loads one pairing controller and the setup UI. After pairing, a second chunk loads chat, calls, music, activities and the rest of the interface together. Navigation keeps these controllers alive through tab changes. A failed download offers a reload without issuing another invitation.
- Create a temporary invitation or paste a code or same-origin link. Shared links put the invitation in a fragment. Duet removes that fragment from the address and current history entry, asks for a name and requires explicit consent. It never puts the code in application history state, analytics or a route. Share through a trusted channel. The recipient, clipboard and chosen share application may retain copies.
- Each person compares the safety code before opening the conversation. A confirmed device goes directly to Chats on return. Display names, photos, moods, previews, unread counts and calls come from the current pair. Empty activity has no seeded substitute.
- Chat has one composer and an always-mounted timeline. The home screen and Calls tab open that conversation. Call launch controls appear in Chat and Calls. Incoming calls can interrupt a pending unpair prompt. Bringing up a sheet during a minimized call keeps the call alive.
- Us groups Notes, Bucket list, Draw together and Listen together. Media consent is per device. Test captures stop before third-party loading. The listening capture is a shared selection awaiting consent, with no playback claim.
- Settings includes profile, appearance, browser permissions, site storage, safety code and End pairing. Permission checks do not start capture. The safe option gets focus on confirmation. Offline revocation hides private content and reports a pending request until the server responds.

## Integration contract

Use the named exports in GOAL-3.md. The same Pair instance goes to each feature. Chat and Gestures receive `active` only on the foreground conversation. The keyed paired tree unmounts on revocation or a change of partner. The top music strip stays in normal flow. The call handler renders direct header buttons and a portal, and emits `duet:call` with `detail.active`. Dialogs using their own Back entry should spread the current history state.

| Source | UI behavior |
| --- | --- |
| Chat `preview(events)` | Reads the latest visible summary. Incoming message, file and sticker IDs stay unread until a matching local read receipt or sender deletion. Visiting a tab alone cannot clear the count. |
| `callLog` | The initiator supplies `{id, video, outcome, seconds}`. History checks fields, deduplicates call IDs and uses the sender to determine direction. A failed log write cannot establish a completed call. |
| `profile` | The latest valid event per sender supplies `{v: 1, name, photo}`. Names are limited to 80 code units. Photo is empty or a JPEG data URL of at most 40,000 characters. Local thumbnails are cropped, resized to at most 160 × 160 and re-encoded. Previous profile events may remain in history. Other features reading Pair.name or Pair.partner directly may still show the original name. |
| Local storage | `duet.ui.confirmed` remembers the confirmed public pair ID. `duet.ui.style.v3` remembers device preferences. A custom wallpaper is local to the device and pair in IndexedDB `duet-ui-v3`. Ending a pair clears the confirmation and removes its wallpaper. The UI leaves the user's sticker library and the retired Stage 2 database alone. |

## Two Android phones

1. On two fresh Chrome profiles with storage enabled, open the same owner-approved HTTPS candidate with its relay and database configured. Both testers need site access. Put one device on cellular and the other on another network. A localhost URL on a laptop cannot serve this trial.
2. Enter the first name and choose **Create invitation**. Share the link privately or copy the code. On the second phone, enter a name, review the invitation and select **Confirm and join**. Compare the safety codes privately. If different, end the pairing. Otherwise confirm on both. Reuse of the invitation in a third fresh session must fail.
3. Check that Chats and Calls have no previous history. Send text with the other phone on Chats, check the preview and unread count, then open the thread and check the read receipt. Create a sticker from a chosen photo, send it, swipe the received sticker and reply. Send a sticker in the reverse direction. Close and reopen both apps. Expect the same conversation and reply quote without a new code.
4. With the conversation open, disconnect one phone, send a message, reconnect and verify exactly one delivery. Change the display name, avatar, mood and wallpaper. Check that the wallpaper stays local. Try rotation, a large system font, TalkBack and the Android keyboard. Back should dismiss a sheet before leaving the screen.
5. From Us, share a note, complete a plan and draw together. Share an embeddable YouTube Music song. Each person must approve YouTube before loading. Try playback and seek on each device, keeping the visible player open. Record actual restrictions, buffering and synchronization.
6. Start a call, grant the requested permissions, answer and check audio and video in both directions. Minimize, switch tabs, open Stickers and dismiss it. In Settings open End pairing, then Keep pairing. Return to the call and hang up. Check direction and timing on both Calls tabs. Restrictive networks may require configured TURN.
7. Disconnect one phone and choose **End pairing for both** there. Expect a pending notice. Reconnect and wait for both to return to setup. Reopen each app and pair again with a new invitation. Check that messages, shared media, notes, previous calls, the custom photo background and old partner information are absent. Saved copies outside Duet remain.

## Run locally

Use Node 24 and Chromium. From the combined checkout, install dependencies, build production assets, then run the two suites sequentially. The paired configuration starts a fresh in-memory relay on port 3162. The legacy launcher requires port 3000. It copies the old entry into a temporary directory, excludes the paired modules and removes the copy afterwards.

```sh
npm ci
npx playwright install chromium
npm run build:worker
node tests/goal-3/ui/legacy.mjs
npm run test:paired
```

To rerun the UI checks, use `npm run test:paired -- tests/goal-3/ui`. After the checks pass, set `DUET_UI_EVIDENCE` to a fresh local directory and run `npm run test:paired -- tests/goal-3/ui/walkthrough.spec.ts`. Do not attach raw traces, browser profiles or screenshots of usable codes. The walkthrough masks the invitation field at capture time.

For the optional local Worker and D1 check, follow the [pairing handoff](https://github.com/gaganaweerakoon/duet/blob/1947e1a2719e87430e9228851f1675960d134811/docs/handoff/goal-3/pairing.md). Miniflare 4 is required by the test harness. The browser check uses temporary self-signed HTTPS and independent Chromium contexts. No deployment is required.

## Verification

The tested UI and test source is `7dce9527edbedd667f843cf1751d37ba2ab2b664`. Only this handoff and PNG evidence follow it. A detached combined checkout used the following heads, with no feature merges into the UI branch.

| Workspace | Git revision |
| --- | --- |
| Pairing | `1947e1a2719e87430e9228851f1675960d134811` |
| Chat | `7e890f851546d7ead8855dad3f2ca2a5473e291a` |
| Together | `310db19d5b992ba5644017eb6996941ec8dc8809` |

The pairing owner included all four heads in `integration/stage-3` at `debad397c3ef4ab0bedcbb78b7b2e177989d6bad`. With the additional candidate test included, all 281 tracked files outside docs matched that revision by Git object ID.

- Node 24.22.3, npm 11.19.1, Playwright Chromium. Production TypeScript, Vite and Worker packaging passed. The initial JS was 96.31 kB gzip. The paired JS was 68.36 kB gzip.
- All 18 UI checks passed on the combined build. Coverage included closing both Chromium processes, rejecting a third profile and recovering one queued message after reopening. Other checks covered blocked storage, interrupted chunk recovery, offline revocation, a clean new pair, an untouched legacy store, Android-sized viewports, Back, focus, labels, rotation, reduced motion, keyboard-sized resizing, sheets over calls, remote media and activity sync.
- Combined Stage 3 run had 52 passes, one timeout in the chat scheduling test and one skipped opt-in live YouTube test. The same scheduling case passed unchanged via `npm run test:paired -- tests/goal-3/chat/chat.spec.ts:158`. The integration-only `tests/goal-3/pairing/candidate.spec.ts` also passed separately. Earlier concurrent runs had additional browser timeouts. The interrupted-download test was corrected to keep the outage active across automatic retries.
- Legacy regression had 138 passes in isolation. In a combined checkout, 136 passed initially and two media tests timed out. Both passed on a separate run with `node tests/goal-3/ui/legacy.mjs tests/goal-2/media-calls/files.spec.ts:22 tests/goal-2/media-calls/limits.spec.ts:47`.
- `DUET_WORKER_BROWSER=1 DUET_WORKER_CALLS=1 node tests/goal-3/pairing/worker.mjs ../scratch/g3-mf4` passed using a separate Miniflare 4.20260730.0 install. This covered D1 upgrade, authorization, asset routing, bidirectional WebP, swipe reply, recovery and revocation over local HTTPS with WebRTC disabled for messaging. A separate call used authenticated ICE lookups, real WebRTC and generated Chromium audio and video sources.
- Earlier development checks included actual expiry after 301 seconds and an axe-core 4.14.1 scan of 11 screens with no remaining automated violations in the checked WCAG A/AA rules. These checks do not replace TalkBack, physical keyboard, camera, network or device testing.

No deployment, private-site access change, physical Android trial, carrier traversal, TURN service or live YouTube playback was verified here. Chrome viewport emulation and network toggling approximate device conditions. The UI needs a reachable origin on cold launch.

## Sanitized screenshots

Both walkthroughs use two fresh sessions and real relay events. The solid block covers the invitation. Names and messages were entered by the test. Each screenshot was taken after the corresponding interaction succeeded.

| Screen | 360 × 760 | 412 × 892 |
| --- | --- | --- |
| Fresh launch | [360 px](../../../tests/goal-3/ui/evidence/360/01-fresh.png) | [412 px](../../../tests/goal-3/ui/evidence/412/01-fresh.png) |
| Invitation | [360 px](../../../tests/goal-3/ui/evidence/360/02-pairing.png) | [412 px](../../../tests/goal-3/ui/evidence/412/02-pairing.png) |
| Empty chat | [360 px](../../../tests/goal-3/ui/evidence/360/03-empty-chat.png) | [412 px](../../../tests/goal-3/ui/evidence/412/03-empty-chat.png) |
| Quoted sticker reply | [360 px](../../../tests/goal-3/ui/evidence/360/04-active-chat.png) | [412 px](../../../tests/goal-3/ui/evidence/412/04-active-chat.png) |
| Sticker tray | [360 px](../../../tests/goal-3/ui/evidence/360/05-stickers.png) | [412 px](../../../tests/goal-3/ui/evidence/412/05-stickers.png) |
| Shared song awaiting consent | [360 px](../../../tests/goal-3/ui/evidence/360/06-listening.png) | [412 px](../../../tests/goal-3/ui/evidence/412/06-listening.png) |
| Us | [360 px](../../../tests/goal-3/ui/evidence/360/07-us.png) | [412 px](../../../tests/goal-3/ui/evidence/412/07-us.png) |
| End pairing | [360 px](../../../tests/goal-3/ui/evidence/360/08-confirmation.png) | [412 px](../../../tests/goal-3/ui/evidence/412/08-confirmation.png) |
| Chats | [360 px](../../../tests/goal-3/ui/evidence/360/09-home.png) | [412 px](../../../tests/goal-3/ui/evidence/412/09-home.png) |
