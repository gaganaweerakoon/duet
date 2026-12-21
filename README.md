# Duet

A mobile web prototype for one private conversation. The initial thread uses a simulated partner named Mira. Duet is built with React, TypeScript, Tailwind CSS v4, shadcn/ui, Lucide and Vite. The color tokens, logos, sample photos and bundled typefaces come from the Duet design kit.

## Trying it on Android

Open the app in Chrome on Android using an HTTPS deployment. Use **Add to Home screen** to try a full-height launch.

| Try this | Result |
| --- | --- |
| Type a message and tap Send | See delivery receipts, typing and a simulated reply. |
| Swipe across a message | Quote the message in your next reply. |
| Hold a message | React, reply, copy, pin, edit your own text or delete. |
| Hold Send while composing | Pick a date and time. Find upcoming messages in the three-dot menu. |
| Tap + | Choose samples, import a test file or sticker, send a GIF or draw. |
| Hold the microphone | Open the recording controls. You can send sample audio without permission. Tap the mic once to switch to circular video messages. |
| Tap the heart | Set a mood, send a hug, leave a note, draw, check off a plan or play sample music. |
| Tap a call icon | Try mic, camera, output, mirroring and quality controls in a simulated call. |
| Tap the name or avatar | Change the sample nickname and photo or explore shared media. |
| Open the three-dot menu | Search, inspect scheduled messages, open calls or simulate offline use. |
| Open Settings | Select light, dark or OLED, choose a color and wallpaper, or reset the demo. |

## Boundaries

Use test content only. Messages, preferences, notes, drawings and files are stored locally in this browser’s IndexedDB, without app-level encryption. Each device has a separate demo. There is no messaging server, real partner, calling service, push delivery, cloud backup, encryption, biometric check or cross-device sync. The view-once control illustrates the interface and offers no security guarantee. Image sizes and call quality are illustrative. No media is compressed.

Recording needs a supported browser on HTTPS or localhost. The demo requests access only after you start recording. Camera and attachment controls use the device picker. The offline switch simulates queueing while the page is open. Scheduled items are processed while the app is active or when you reopen it. Sample playback and local drawing work on this device. A deliberate tap on an external link can take you to that site.

To start again, choose **Menu → Settings → Reset prototype** and confirm. This removes locally stored prototype content on this browser.

## Development

Use Node.js 22.12+ and npm. From the folder containing package.json run the following commands.

```sh
npm ci
npm run dev
```

Run a production build and a local preview with the following commands.

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 3000
```

Set CODEX_PREVIEW_HOST to the assigned preview hostname when serving through a Cloud preview. The default build has no externally hosted scripts or fonts. The local browser demo requires no API keys.

## Mobile interaction checks

Build once before running Playwright. Use a free port 3000 or an existing local copy of the production preview on that port.

```sh
npx playwright install chromium
npm run build
npm test
```

To use a system Chromium installation, set DUET_CHROME to its executable path. The tests use independent browser contexts, touch input, narrow viewports and browser history. They do not test physical cameras or biometric hardware.

## Project map

- src/duet.css and src/fonts contain the brand tokens and typography.
- src/index.css contains the layout, touch sizes and responsive behavior.
- src/components/ui contains shadcn/ui primitives.
- src/model.tsx holds demo data, IndexedDB storage, navigation, reply timers and the simulated delivery queue.
- src/Chat.tsx, Media.tsx, More.tsx, Calls.tsx and Us.tsx implement the screens.
- public/licenses contains font and UI licenses and the sample photo source list.
