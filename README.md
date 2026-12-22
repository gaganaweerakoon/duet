# Duet

A mobile web prototype for one private conversation. The initial thread uses a simulated partner named Mira. Duet is built with React, TypeScript, Tailwind CSS v4, shadcn/ui, Lucide and Vite. The color tokens, logos, sample photos and bundled typefaces come from the Duet design kit.

## Live chat on two devices

Use current Chrome on HTTPS on both phones. For a quick desktop test, use two browser profiles at the same localhost preview. Use test data and a trusted Wi-Fi network that allows direct connections between clients.

1. On both devices open **Chats → Live chat**. Keep the pages open.
2. On A tap **Create invite**. Copy the entire code and share it privately with B.
3. On B choose **Join with code**, paste the invitation and tap **Create answer**. Send the new code privately back to A.
4. On A paste the answer into **Answer code** and tap **Connect**. Both headers should read **Connected · Direct**.
5. Send text in both directions. **Delivered** means the partner's session acknowledged the message. Start a voice or video call from inside Live chat. The caller is prompted for access before ringing. The partner must answer before the caller publishes tracks. End the call to release both devices.

This is a direct WebRTC session. There is no signaling service, STUN or TURN relay. Connection codes contain network information. Never post them in a public repository. Choose a new invite if pairing times out. Firewalls, managed browsers, isolated Wi-Fi, browser permissions and background suspension can prevent communication. There is no account verification, persistent live history, background delivery or push. WebRTC protects traffic in transit. Duet has no verified partner identity or independent end-to-end security audit. Treat the other endpoint as able to record anything it receives. Leaving Live chat or reloading ends the session.

## Trying the local demo on Android

Open the app in Chrome on Android using an HTTPS deployment. Use **Add to Home screen** to try a full-height launch. On Chats, select the conversation marked Demo. Back returns to Chats, where the bottom tabs open Calls, Us and Settings. The direct link `/#chat` opens the demo conversation.

| Try this | Result |
| --- | --- |
| Type a message and tap Send | See delivery receipts, typing and a simulated reply. |
| Swipe across a message | Quote the message in your next reply. |
| Hold a message | React, reply, copy, pin, edit your own text or delete. |
| Hold Send while composing | Pick a date and time. Find upcoming messages in the three-dot menu. |
| Tap the sticker icon in the message field | Search stickers or import a local sticker. |
| Tap + | Choose samples, import a test file, send a GIF or draw. |
| Hold the microphone | Open the recording controls. You can send sample audio without permission. Tap the mic once to switch to circular video messages. |
| Type /hug or /kiss and press Send | Play a temporary animated gesture with optional vibration. No message is added. In Live chat, both devices need the updated app and an open connection. A hidden tab plays pending gestures on return. |
| Open the Us tab | Set a mood, leave a note, draw, check off a plan or play sample music. |
| Tap a call icon | Try mic, camera, output, mirroring and quality controls in a simulated call. |
| Tap the name or avatar | Change the sample nickname and photo or explore shared media. |
| Open the three-dot menu | Search the conversation, open shared media or inspect scheduled messages. |
| Open the Settings tab | Choose a theme, wallpaper, offline simulation or reset. Stars & flowers is the default. Plain and photo options are also available. |

## Local demo boundaries

Use test content only. Messages, preferences, notes, drawings and files are stored locally in this browser’s IndexedDB, without app-level encryption. Each device has a separate demo. The demo partner and calls are simulated. Demo content stays separate from Live chat. The view-once control illustrates the interface and offers no security guarantee. For eligible large photos, High uses lossy JPEG encoding and aims for 1 MB or less. Original preserves the input. Demo call quality controls are illustrative.

Recording needs a supported browser on HTTPS or localhost. The demo requests access only after you start recording. Camera and attachment controls use the device picker. The offline switch simulates queueing while the page is open. Scheduled items are processed while the app is active or when you reopen it. Sample playback and local drawing work on this device. A deliberate tap on an external link can take you to that site.

To start again, choose **Chats → Settings → Reset prototype** and confirm. This removes locally stored prototype content on this browser.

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

To use a system Chromium installation, set DUET_CHROME to its executable path. The tests use independent browser contexts, touch input, narrow viewports and browser history. The two-peer test requires a WebRTC-capable browser with a direct network path and generates synthetic audio and video. It does not test physical cameras or biometric hardware.

## Project map

- src/live contains the direct connection, pairing, message and call logic.

- src/duet.css and src/fonts contain the brand tokens and typography.
- src/index.css contains the layout, touch sizes and responsive behavior.
- src/components/ui contains shadcn/ui primitives.
- src/model.tsx holds demo data, IndexedDB storage, navigation, reply timers and the simulated delivery queue.
- src/Chat.tsx, Media.tsx, More.tsx, Calls.tsx and Us.tsx implement the screens.
- public/licenses contains font and UI licenses and the sample photo source list.
