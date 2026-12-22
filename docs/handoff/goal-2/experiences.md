# Goal 2 · Synchronized activities

[PR #7](https://github.com/gaganaweerakoon/duet/pull/7) targets `development` and depends on [PR #5](https://github.com/gaganaweerakoon/duet/pull/5). The tested application and tests are at [c1ef786](https://github.com/gaganaweerakoon/duet/commit/c1ef786b67840ce2cab6a78289bf8456ad8cb0b1). The handoff follows in a documentation-only commit. Review the assigned changes with `git diff origin/goal-2/base...HEAD`. The base is `33cc12e`.

## Reproduce

Node 24.22.3, npm 11.19.1, Playwright 1.66.1 and Chromium headless shell 161. Use a browser with WebRTC and keep port 3000 free for the production preview.

```sh
npm ci
npx playwright install chromium
npm run build
npm test -- tests/live
npm test -- tests/goal-2/experiences
npm test
```

| Check | Result |
| --- | --- |
| Untouched base | Build passed. Live 3/3. Complete suite 70/73. |
| Production build with activities | Passed. Vite reported its existing chunk-size warning. |
| New two-context tests | 10/10 passed in 55.8 s. Real peer connections and ordered data channels in isolated browser contexts. |
| Complete suite | 81 of 83 passed in 4.1 minutes, including all 10 activity tests and all 3 Live tests. Audio selection and scheduled cancellation failed on both this branch and the untouched base. |
| Scope and formatting | `git diff --check origin/goal-2/base...HEAD` and `npx prettier --check src/live/features/us tests/goal-2/experiences` passed. |

The baseline failures were a strict match for two Play audio buttons (`tests/ui/audio.spec.ts:3`), Dark Mint send contrast below 4.5 (`tests/ui/layout.spec.ts:58`) and a cancellation missing after immediate reload (`tests/ui/schedule.spec.ts:3`). On a separate build of the untouched base, the audio failure reproduced and the contrast and schedule checks passed on retry. Shared assertions, styles and configuration are unchanged.

- `shared.spec.ts` checks independent moods, all three affection actions, haptic opt-in, dropped acknowledgments, simultaneous edits, deletion versus edit, completion and reopening, delayed retry, Back, channel loss and text fallback.
- `restore.spec.ts` pairs with a third context before restoring with the original partner in reversed pairing roles. It checks stale frames, decline, cancel, clearing, repeated restore, ownership, no vibration replay, invalid data and blocked storage.
- `media.spec.ts` checks scaled touch previews and final coordinates, a dropped stroke, own undo, simultaneous clear, late music join, drift correction after an induced seek, autoplay rejection, retries, track switching and cleanup.
- Additional browser checks used a separately built, unmodified `goal-2/base` on the other end. Text and acknowledgments worked in both directions while activities reported unavailable. Two updated peers also edited a plan during a video call with generated media, retained it afterward and released all local tracks. With acknowledgments withheld, 16 notes of 1,000 characters filled the queue, further edits were disabled, and both copies converged in order after recovery. The oversized snapshot was refused. A separate stylus check sent 440 move events across different canvas sizes. The resulting 241-point polyline preserved the normalized endpoint (940, 750).

## Two Android phones

1. Use current Chrome, separate profiles and a trusted Wi-Fi network that permits direct communication. Use the same build on both phones in a secure context. One local option with Android developer tools is to run `npm run preview -- --host localhost --port 3000 --strictPort` after building, use `adb -s SERIAL reverse tcp:3000 tcp:3000` for each connected test phone, then open `http://localhost:3000` on both. No public deployment is needed.
2. Both open **Menu → Live chat**. A chooses **Create invite**. B chooses **Join with code**, pastes A’s full code and chooses **Create answer**. A pastes B’s answer into **Answer code** and taps **Connect**. Exchange the codes privately. Check **Connected · Direct** and send a test message each way.
3. Open **Live activities** on both. Set different moods and clear one. Turn on **Vibrate for affection** on one phone only. Send a Hug to each. Confirm the receiving phone shows the right action. Vibration depends on browser support and reduced-motion settings.
4. In **Love notes**, add a note and edit it on both phones before either saves. Check the same result on both. Delete while the other phone has an edit open. In **Bucket list**, add, edit, check, reopen and delete a plan. Close and reopen the sheet without leaving Live chat.
5. In **Draw together**, use different screen orientations and ink colors. Draw on both phones, undo your own stroke, then clear for both. In **Listen together**, A starts a track. B opens the player later and taps **Join playback**. Seek, pause and switch tracks. Check that leaving the player stops local audio.
6. Pause music and wait for pending changes to clear. In **Saved snapshot**, A taps **Save on this device**. Leave Live chat and pair again. Both start empty. A chooses **Offer saved snapshot**. B declines once, then accepts a fresh offer. Compare moods, notes, plans and strokes. A taps **Clear local snapshot**. Leaving the chat ends the connection. Remove each test phone’s port mapping with `adb -s SERIAL reverse --remove tcp:3000` if used.

## Protocol and limits

- The panel opens one negotiated, ordered `duet-us-v1` channel at ID 6 on the existing peer. A versioned hello and welcome establish fresh per-session nonces. Unknown versions cannot enable actions. The feature never replaces base handlers or sends activities through chat.
- Each side assigns a sequence number. Operations apply optimistically, acknowledge in order and retry the same ID. The receiver ignores repeats. The bounded log sorts by Lamport time with the answerer last at a tie. Edits and check marks update distinct fields. Deletion removes the target, so a late edit cannot recreate it. A new board ID invalidates concurrent pre-clear strokes. Undo checks authorship.
- Limits per side are 512 operations and 768 KiB of operation frames per session. A frame is at most 48 KiB. Sending pauses above 128 KiB buffered. The queue allows 16 pending changes plus a pause on exit. Retry is manual after eight attempts. Excessive incoming traffic above 160 frames per second closes only the feature channel. No cross-session outbox exists.
- Drawings use up to 400 normalized point pairs per stroke. Move previews are coalesced at 80 ms intervals and expire. The final polyline is acknowledged and retried. The player uses only the two bundled tracks. A local gesture joins playback. Position samples every 500 ms correct differences over 350 ms. Latency, suspension and autoplay restrictions can affect timing.
- A device holds at most one explicitly saved snapshot in local storage, up to 40 KiB. It can be read by anyone using that browser profile. Clear it from **Saved snapshot** or clear site data. The offer contains no saved content. Both users must opt in for each replacement, with a 30-second consent window. The saving device keeps its authorship if pairing roles reverse. Affection, haptics and playback are excluded. Clearing a copy cannot recall content already shared.
- No identity verification, relay, background delivery or shared cloud storage. An ended connection requires a new pairing. Unsaved changes are session-only. Browser contexts used real WebRTC, with synthetic media and vibration instrumentation. Physical Android phones, radios, speakers and vibration hardware remain unverified.
