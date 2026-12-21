# Duet Goal 1 · UI

**leosky-404** · `agent/ui` → `development` · [PR #3](https://github.com/gaganaweerakoon/duet/pull/3)

## Acceptance walkthrough

Use a fresh browser profile. Reset removes this browser’s demo data.

- [x] Tap the avatar. Change Mira to Mimi, save and try a sample photo. Open a recent thumbnail and go Back. View-once media stays out of the strip.
- [x] Open **Settings → Appearance**. Choose Dark, Ocean and Sea. Check the preview, go Back through all three pages and reload.
- [x] In **Search chat**, try an absent word, then “beach”. Select the result. The message flashes and receives focus. Press Enter, try a reaction or pin, then cancel a deletion. Replacing a pin asks first.
- [x] Seek in the sample recording. Try **Attach → Voice → Send sample audio**. Playing the second recording pauses the first.
- [x] Hold Send on a draft. Reject a past time, schedule a future one and cancel it from **Menu → Scheduled messages**.
- [x] Preview device verification and App lock. Review Storage. Open reset and press Enter to cancel. Reopen and confirm **Reset prototype**. Reload to verify the default chat.

## Verification

Node 24.22.3, npm 11.19.1 and Playwright 1.66.1. Each suite starts a fresh production preview on 127.0.0.1 port 3000.

| Command | Result |
| --- | --- |
| `npm ci` | Installed the locked dependencies without changing the lockfile |
| `npx playwright install chromium --only-shell` | Installed Chromium 161.0.8219.4 |
| `npm run build` | TypeScript and Vite passed |
| `npm test -- tests/ui` | 17 UI tests passed |
| `npm test` | 23 passed, including all 6 unchanged shared flows |
| `DUET_CAPTURE_UI=1 npm test -- tests/ui/journey.spec.ts tests/ui/launch.spec.ts` | 3 passed, 8 images captured using bundled samples and a fixed demo clock |

The baseline passed 5/6 on system Chromium. After a swipe, Chromium suppressed the immediate tap on Send. The fix passes the unchanged shared test. Manual touch checks also covered vertical scroll and dragging the waveform without triggering a reply.

Tests cover 320×640, 360×760, 390×844, a 320×340 keyboard viewport and 760×360 landscape. All 12 theme and accent combinations met 4.5:1 for sampled bubble text, timestamps, selected theme, status and Send colors.

## Integration and limitations

- The registry, route payloads, context, storage keys and shared tests are unchanged. The shell restores focus by history level and suppresses horizontal browser panning on bubbles. Messaging owns gesture dispatch. Recheck swipe → Send, keyboard insets, overlay stacking and audio switching after integration.
- Profile photos accept PNG, JPEG, WebP or GIF up to 10 MB. Storage measures local blobs and estimates record size without browser overhead. Discarded files may remain until the next visit.
- Pairing, lock, calls and delivery are local simulations. No encryption, push or sync. Scheduled items need the demo running and simulated offline mode off. Waveform bars are illustrative. Playback depends on browser codecs.
- Playwright emulates touch and keyboard resize. Install eligibility uses a synthetic browser event in tests. Physical Android, OS keyboards and installation remain untested. There is no offline app cache.

## Screenshots

| Compact light chat | Message actions | Dark chat |
| --- | --- | --- |
| ![320 × 640 chat](chat-compact.png) | ![360 × 760 actions](actions.png) | ![390 × 844 dark chat](chat-dark.png) |

[Appearance](appearance-dark.png) · [Wallpaper contrast](wallpaper-dark.png) · [Settings](settings-dark.png) · [Pairing](pairing-dark.png) · [Pending message](pending-dark.png)
