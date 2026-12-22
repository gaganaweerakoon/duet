# Duet

A mobile web prototype for one private conversation. The initial thread uses a simulated partner named Mira. Duet is built with React, TypeScript, Tailwind CSS v4, shadcn/ui, Lucide and Vite. The color tokens, logos, sample photos and bundled typefaces come from the Duet design kit.

## Live chat on two devices

Use current Chrome on HTTPS on both phones. For a quick desktop test, use two browser profiles at the same localhost preview. Use test data and a trusted Wi-Fi network that allows direct connections between clients.

1. On both devices open **Chats → Live chat**. Keep the pages open.
2. On phone A tap **Create quick invite** and send the code privately to phone B. It expires after 150 seconds.
3. On B tap **Join quick invite**, paste the code and tap **Join**. Wait until both screens say **Connected · Direct**.
4. Send a message each way. **Delivered** requires a peer acknowledgment. **Read** requires the conversation to be visible and focused with the message in view. Try replies, edits, reactions, pinned messages, search and scheduling. Send `/hug` or `/kiss` alone to play an effect. Gestures stay outside history.
5. Tap **Files** to offer a test photo, sticker, audio, video or document up to 16 MiB. The recipient has to accept it. **Original** preserves bytes and metadata. **High** makes a smaller, lossy copy of eligible photos.
6. Start a voice or video call and answer on B. Check that text held to the camera reads normally on the other phone. Try a file transfer during the call. End it and check that the camera and mic indicators turn off. Video quality depends on the devices and connection.
7. In **Live activities**, share moods, notes, plans, a drawing and playback of the bundled tracks. The main **Us** tab is the separate demo.

If quick pairing is unavailable, use **Manual pairing**. A chooses **Create invite**. B uses **Join with code**, pastes the invite and taps **Create answer**. A pastes that answer in **Answer code** and taps **Connect**. Both codes contain network details. Share them only with the intended partner.

### Session and privacy limits

Direct WebRTC protects traffic in transit. The pairing service processes connection details. Messages, activities, files and calls travel directly between peers. There is no STUN or TURN service. Isolated Wi-Fi, firewalls and background suspension can prevent communication. There is no account verification, independent security audit, background delivery or native push. Use test content only.

Leaving or refreshing ends the connection. Live history is temporary by default. To test recovery, enable **Local history → Save this session locally** on both devices before disconnecting, pair again and confirm the saved conversation on both sides. Local data in IndexedDB lacks app-level encryption. Scheduling and retry need an active or resumed session. Check the recipient before resuming.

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

Use Node.js 24 and npm. From the folder containing package.json run the following commands.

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

### Hosting quick invites

`npm start` builds the app and serves both assets and in-memory pairing on loopback. Development and preview also include the pairing middleware. Keep both devices on the same service. For trusted local HTTPS see [the network setup](docs/handoff/goal-2/connection.md).

The private Sites variant uses a Worker and a D1 binding named `DB`. In a configured Sites checkout, omit the static entry from the hosting manifest, run `npm run build -- --outDir dist-client`, then `node server/build-site.mjs` with a clean output directory. The Worker packages the client, manifest and migration. It stores encrypted offer and answer payloads with hashed lookup tokens. The service can see the setup data during exchange. Successful retrieval or cancellation removes the room. Expired rooms become inaccessible and are purged on the next creation. The database is separate from chat history. A plain static deployment supports manual pairing.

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
