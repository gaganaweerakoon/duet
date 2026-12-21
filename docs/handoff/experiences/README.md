# Goal 1 · Shared experiences

[PR #2](https://github.com/gaganaweerakoon/duet/pull/2) targets `development` from `agent/experiences`. The implementation and tests are at `b1b4aae` on the `7b226b0` baseline. Only this handoff and its screenshots follow that code checkpoint.

**12 of 12 experience tests passed. The default full suite passed 17 of 18.** The single failed assertion also failed on the starting snapshot. See the Messaging follow-up below.

## Acceptance walkthrough

- [x] Open **Us** from the chat heart. Change **My mood**, clear it, then choose **Loved**. Mira’s simulated mood stays independent. Cancel a Kiss. Send one Hug and choose **View chat**. Check for one message. The offline variant shows a queued message. Reduced motion suppresses the effect and vibration.
- [x] In **Love notes**, write a multiline note. Edit it, delete it, then choose **Undo**. Search for part of a line. The sample partner note is read-only.
- [x] In **Bucket list**, add a picnic, edit it, check it off, filter to **Done**, then tap it to reopen. The pencil exposes removal and **Write a note from this plan**. Change the copy before saving. The plan keeps its own text. Return to Us and reload to check the mood, latest note and next open plan.
- [x] In **Draw together**, change brush width and color. Draw, undo, redo and cancel a clear. Send immediately after a stroke. Reload chat and open the drawing. The test decodes a 720×800 PNG and checks a pixel at the stroke end. A failed export can be retried. Back during encoding keeps the strokes without sending.
- [x] Open **Listen together**. Play, seek and change tracks. Share **Sunday**, reload, open it from chat, play, pause, seek to the end and replay. Back releases audio. A failed track offers retry or another bundled sample.
- [x] In **Menu → Settings → Reset prototype**, confirm reset. Verify the original mood, notes and plans return, the canvas is blank, and the added Hug, PNG and song are gone.

## Screenshots

Captured at 2× device scale with local sample content. Each column links to the full image.

| [Us · 320×640](light-filled.png) | [Notes · 320×640](light-notes.png) | [Plans · OLED 360×760](oled-plans.png) |
| --- | --- | --- |
| ![Mood, affection actions and latest previews](light-filled.png) | ![Edited note alongside Mira’s note](light-notes.png) | ![Reopened picnic and remaining count](oled-plans.png) |

| [Drawing · 320×640](light-drawing.png) | [Chat · dark 390×844](dark-chat.png) | [Player · dark 390×844](dark-player.png) |
| --- | --- | --- |
| ![Sunrise sketch with six inks](light-drawing.png) | ![One hug, the drawing and Sunday in chat](dark-chat.png) | ![Saltwater playing locally after switching tracks](dark-player.png) |

## Verification

Used Node 24.22.3, npm 11.19.1 and Playwright 1.66.1. Tests launched fresh production previews on `127.0.0.1:3000`.

| Command | Result |
| --- | --- |
| `npm ci` and `npm run build` | Passed on the starting snapshot and production build passed after changes |
| `DUET_CHROME="$(command -v chromium)" npm test` on the untouched baseline | 5/6 with system Chromium 156. Swipe reply failed at `tests/flows.spec.ts:72` |
| `npx playwright install chromium --only-shell` | Installed matching Chromium headless shell 161 for the following runs |
| `npm test -- tests/experiences` | 12/12 passed |
| `npm test` | 17/18 passed. The same shared swipe-reply assertion failed |
| `npx tsc --noEmit --skipLibCheck --moduleResolution Bundler --module ESNext --jsx react-jsx --target ES2022 --lib ES2023,DOM tests/experiences/*.ts` | Passed |
| `npx prettier --check src/Us.tsx src/experiences tests/experiences` and `git diff --check origin/development...HEAD` | Passed |

A separate diagnostic run with `npm test -- --config ../scratch/paced.config.ts` passed **18/18**. The temporary config outside the checkout imported the project config, resolved its paths from the repository root and set `use.launchOptions.slowMo` to 350 ms. The swipe case still failed at 120 ms. The default run above remains the regression result.

Additional scripted walkthroughs used the same production assets on loopback port 4173. The entire journey through reset passed at 320×640 light, 360×760 OLED and 390×844 dark with no page errors or horizontal overflow. Checked 320×405 reduced height, 760×360 landscape, empty data, a 24-character nickname, 300-character unbroken input, keyboard controls and Escape. Device tests used browser touch and pen emulation. Physical Android hardware, vibration strength and a real IME remain unverified.

## Integration and limits

- **Messaging follow-up.** After a fast synthetic swipe the immediately following Send tap produced pointer and touch events but no click. The draft stayed in the composer, so the expected quote was absent. Reproduce with `npm test -- tests/flows.spec.ts:64`. Investigate the swipe recognizer and touch handling in Chat while preserving vertical scrolling. The drawing surface consumes native touch gestures locally. Shared chat, config and tests are unchanged.
- The existing routes, exports, `duet-v1` record, reset and `send` flow remain in place. Art uses a `saveBlob` key. Songs keep their title in `text` for the chat route. Sharing preserves the active reply. The player preview follows the last shared sample.
- Delivery and joint listening are simulated. Storage is browser-local and asynchronous. Reloading before an IndexedDB write commits can lose a change. Tests observe the saved record before reloading. Undo covers the last removal while the page stays open. Unsent form drafts, filters and redo history are temporary.
