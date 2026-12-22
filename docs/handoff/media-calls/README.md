# Media and calls · Goal 1

Branch `agent/media-calls` runs against the shared development snapshot `7b226b0`. The samples, previews, recordings and simulated calls use only this browser. Test with sample content.

## Walkthrough

- [x] Open **Attach → Gallery**. Choose a photo, compare measured sizes, add a caption and send. Repeat with **Original**. Open each from chat and download after reload. A generated 2700 × 1800 JPEG downloaded byte-for-byte unchanged at 4,277,364 bytes. High quality produced a 1611 × 1074 JPEG of 919,617 bytes, displayed as 919.6 KB in Chromium.
- [x] Choose **Attach → Stickers → Import sticker** to save or send a WebP, PNG or GIF. Search the bundled GIFs, preview one and cancel. Try an empty file or a damaged image. The preview blocks invalid sends.
- [x] In **Camera**, try a sample video with **View once**. Open it, return with Back and check the disabled Opened control. **Menu → Shared media** excludes these messages. Swipe between normal items, zoom and pan, select a thumbnail or jump to chat. Files can be downloaded from the Files filter.
- [x] Open **Attach → Voice** or hold the mic. Use the sample if permission is denied. With a test stream, start, pause, resume, finish and review. Discard or send once. Repeat with circular video. Dismiss while permission is pending to verify late tracks stop.
- [x] Start **Video call**. Mute, choose High and Bluetooth, enable front mirroring, switch to the rear camera and minimize. Visit Us, press Back, send a sample photo and restore. Check elapsed time and controls. End twice rapidly and check one history row. Use **Menu → Calls** to decline an incoming video call and answer an incoming voice call. Back or Escape closes call settings first.

## Verification

Use Node 22.12+ and a free port 3000 on 127.0.0.1. These checks used Node 24.22.3, npm 11.19.1 and system Chromium 156.0.8078.79. Playwright starts the production preview.

```sh
npm ci
export DUET_CHROME="$(command -v chromium)"
npm run build
npm test -- tests/media-calls
npm test
git diff --check origin/development...HEAD
git diff --name-only origin/development...HEAD
git status --short
```

- **Build and tests** — production build passed. The role command passed 16/16. Earlier full runs on Chromium 156 and Playwright Chromium 161 finished 21/22 due to the shared gesture below. In a later run the gesture passed but Chromium aborted an offline reload during the automatic return to chat. The offline test now checks chat navigation is complete before requesting reload. The five focused persistence and recovery tests passed after the reload fix. The PR records verification of the final head.
- **Viewport checks** covered 320 × 640, 360 × 760, 390 × 844, landscape 640 × 320 and a 320 × 344 keyboard-height simulation. The caption field and send button remained visible. Separate reduced-motion checks found no horizontal overflow in the tested panels. A separate scripted check verified WebP and GIF sticker import after reload, live audio levels and discarding a paused recording.
- **Shared test caveat** — the unmodified baseline first passed 5/6. At `tests/flows.spec.ts:72` the quote was missing after the simulated swipe and Send tap. The isolated baseline rerun passed. On this branch, `npm test -- tests/flows.spec.ts:64 --repeat-each=3` passed once and failed twice. The same failure recurred intermittently with Chromium 156 and the Playwright 161 headless shell. The snapshot still showed “Reply to Mira” and the unsent “Absolutely” draft, before the recording step. The Messaging owner should check that first tap after swipe on device. Shared sources and assertions are unchanged. Defer optional cropping, rotation tools and estimated video compression until the shared suite is stable.

## Browser and integration notes

- Attachments are limited to 45 MB and photo previews to 48 megapixels. The browser applies EXIF orientation. Large opaque JPEG, PNG and supported WebP stills use bounded canvas encodes from the source, with a 2560 px maximum long edge. JPEG output is lossy and removes metadata. The 500 KB–1 MB target varies with content. Original can retain metadata. Small files, alpha or animation and unsupported conversions stay intact. Unsupported image types such as HEIC are rejected.
- Recording needs a secure context, permission, MediaRecorder and a locally playable browser codec. The recorder uses the browser’s default container and MIME type. Tests use synthetic audio and canvas streams. The four-second VP8/Opus WebM sample uses the bundled sea photo and shore audio. MP3 and WebM playback were checked in Chromium. Other codecs, native Android pickers and physical hardware need device testing.
- View once is a UI simulation with no confidentiality guarantee. Calls, output routes and quality changes are simulated. No partner is contacted. Video files retain their original bytes.
- The existing send, reply, IndexedDB, route and component contracts are unchanged. Only local preview URLs are temporary. Uploaded and recorded files use saveBlob keys. An immediate reload at drawer dismissal exposed a race with the provider’s asynchronous write. Media now queues a read of the existing duet-v1 record after the provider effect, keeping the preview open until that transaction settles. Storage failures still use the provider’s session-only fallback.
- Call settings use one same-level history entry. Media sends unwind to the minimized call. For integration, keep the chat mounted and preserve the current view stack on Back. A shared API to return to the minimized call would also let sibling screens preserve it when they currently call home(). The owner can update the root README’s former illustrative-only photo sizing note during integration.

## Screen captures

The recording meter uses a synthetic audio signal. The partner, self-view and shared pictures are bundled samples.

| Light · 360 × 760 | Light · 360 × 760 | OLED · 320 × 640 |
| --- | --- | --- |
| [Share](share.png) | [Hands-free recording](active.png) | [Shared media](darkgallery.png) |
| ![Share sheet](share.png) | ![Recording controls](active.png) | ![Compact gallery](darkgallery.png) |

| Video · 390 × 844 | Settings · 390 × 844 | Minimized · 390 × 844 |
| --- | --- | --- |
| [Active call](call.png) | [Quality and audio](quality.png) | [Return from chat](mini.png) |
| ![Simulated video call](call.png) | ![Call options](quality.png) | ![Call timer over chat](mini.png) |
