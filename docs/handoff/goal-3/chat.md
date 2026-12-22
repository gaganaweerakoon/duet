# Stage 3 chat, stickers, media and calls

[PR #14](https://github.com/gaganaweerakoon/duet/pull/14) compares `goal-3/chat` with `goal-3/base`. The pairing owner assembles the release. Open the combined Stage 3 build for the phone trial. The chat branch alone still has the base entry point.

## Try it on two Android phones

1. Give both testers access to the same trusted HTTPS build. Use fresh Chrome profiles, one on mobile data and one on Wi-Fi. Create an invitation on A, send it privately, confirm the join on B and compare the safety codes before accepting. A third fresh profile should be unable to reuse the invitation.
2. Leave B on Chats. Send a message from A, check delivery and unread state, then open the chat on B and check Read on A. Try a short horizontal drag and a vertical scroll. A longer sideways swipe or **Message actions → Reply** should start a quote. Send it, edit the original and reload. Delete the original and check both the message and quote show the deletion.
3. On A, open **Stickers → Create sticker** or choose the camera icon. Crop, rotate, add text, export the WebP and save it. Tap the tile once. On B, swipe the received sticker, send the quoted reply and create a sticker to send back. Check Favorites and Recents. Remove a local tile and verify its sent message remains.
4. Try **Import stickers** with several accessible WebPs, a duplicate and an unreadable file. Where the browser offers **Choose folder and enable sync**, select an accessible folder containing WebPs. Add a file, return to the app, refresh and relaunch. Confirm only one copy appeared. Revoke access, refresh, then use **Stop folder sync**. On phones without directory handles use the multi-file picker.
5. In **Chat tools → Attach**, send the same large still in Original and High, record a voice note and circular clip, and share a document. Decline, accept, cancel a download, retry and check **Shared gallery**. Compare an Original download against the source. Test an HTTP or HTTPS link and use Search to return to the message.
6. Disconnect A, send text, confirm Queued and close both tabs. Restore data, reopen both without a code and check for exactly one copy. Use **Chat tools → Schedule message** or hold Send with a draft. Schedule a message a few minutes ahead and keep or reopen Duet online after its due time. Check reactions, pins and the transient `/hug` and `/kiss` gestures. Exercise a shared song, seek, mood and Notes in the combined app.
7. Start voice and video calls. Check decline and timeout before answering a fresh call. Verify two-way audio, readable text held up to the remote camera, mute, camera off, front/rear switching and the route label. Minimize, navigate to Chats or Us, restore and hang up. Confirm capture indicators disappear. Unpair during another call and check both phones after reopening. A fresh pair must start without the old thread or scheduled jobs. The device sticker library should remain.

## Mounting and events

The UI mounts `Calls({pair})` throughout the paired session, including Home, and `Chat({pair,active})` in a flex column with zero minimum height. Key the subtree by pair ID. Keep it mounted when hidden. Import `preview(events)` from Chat for the home summary. Local structural types match Pair without importing another workspace into the branch. No new packages or production fixture routes are required.

| Kind | Contract |
| --- | --- |
| `message` | Text and optional `reply` containing the original event ID. A scheduled message also carries a stable token. Render quotes from the latest authorized state, including deletion. |
| `reaction`, `pin`, `edit`, `delete` | Reference `target`. Reactions carry `emoji`, pins carry `on` and edits carry `text`. Only the original author can edit or delete. Deletion is a timeline tombstone. It cannot erase copies someone saved. |
| `receipt` | `ids` and `state` of delivered or read. Queued and Failed come from Pair. Sent requires server acknowledgment. Delivery requires the other client to receive the event. Read requires a focused, visible, active timeline, an intersecting row and no obscuring modal. |
| `typing`, `gesture` | Short-lived `on` updates and exact slash commands sent as `{kind: "hug"}` or `{kind: "kiss"}`. Together renders gestures. |
| `file`, `sticker`, `fileDecision` | Validated metadata, SHA-256, opaque Pair reference, optional reply, circle and lossy flags. A decision has `target` and `state` of accepted or declined. The receiver verifies size and digest before presentation. |
| `call`, `callLog` | Expiring ring, answer and end signals over Pair. Only the caller emits a durable summary with `id`, `video`, `outcome` and `seconds`. Outcomes are ended, declined, canceled, missed, busy or failed. The window event `duet:call` carries `detail.active` for playback and open sheets. |

The timeline initially mounts up to 100 rows. Search, pins and quote jumps resolve against the full cached set. Message sending and retries use the durable transport even with WebRTC unavailable. Typing, gestures, uploads and dialing require connectivity.

## Boundaries and setup

- Scheduled drafts live in local IndexedDB as readable text, scoped by pair ID, with up to 32 jobs. Only an open, connected client can dispatch them. A lease avoids competing sends across tabs. Revocation unmounts the dispatcher and drops jobs. The next pairing also purges other pair IDs. Clearing site data loses unsent drafts.
- The local sticker library stores up to 120 files or 32 MiB, with a 2 MiB and 4 megapixel limit per imported sticker. The editor exports a 512 × 512 still. Multi-file import preserves animated WebP bytes. Folder access is opt-in, read-only and limited to top-level WebPs in the selected directory. A scan considers up to 3,000 entries and 120 new files, tracking filename, size and modification time. A content digest catches copies. No background service, broad storage permission, private WhatsApp lookup or native bridge is used.
- Files use Pair upload and download with cancellation. The relay allows 16 MiB per file, 64 MiB per pair and up to 30 days of file retention. Documents download as inert binary. Documents and files advertised above 1 MiB require a deliberate download. Canceling an upload before enqueue sends no message. Original retains bytes and embedded metadata. High targets roughly 500 KB–1 MB on eligible stills. Small, animated, transparent or unsuitable images may keep the original. Recordings stop at 60 seconds or the file limit. Playback depends on browser codecs.
- Calling requires HTTPS, WebRTC, both clients open and consent for the microphone and any camera. The caller publishes tracks only after Answer. Signaling expires in 45 seconds and ringing times out after 35 seconds. Adaptation uses browser RTP stats. A network without a direct path may require TURN. Pair supplies authenticated ICE configuration. The default STUN setting is configurable with `DUET_STUN_URLS`. Optional `DUET_TURN_URLS` and a server-only `DUET_TURN_SECRET` of at least 32 characters require an operating TURN service. The client distinguishes configured TURN from an actual nominated relay route. No TURN server was supplied for this trial.

## Reproduce the checks

Use Node 24, npm, Chromium and OpenSSL. In the combined tree run the following commands. The full suite isolates the legacy fixtures from the real entry point.

```sh
npm ci
npx playwright install chromium
npm run build
npm test
DUET_EVIDENCE=/tmp/duet-chat node tests/goal-3/chat/phones.mjs
```

For a focused run in the chat-only checkout, point `DUET_PAIR_ROOT` at a pairing checkout with dependencies installed. In the combined checkout leave it unset. The fixture deliberately skips when the real transport is missing.

```sh
npm run build
DUET_PAIR_ROOT=/absolute/path/to/pairing npm test -- tests/goal-3/chat
```

The focused harness builds the same components and real Pair against an in-memory SQLite relay. Its generated camera and audio inputs exercise Chromium MediaRecorder, WebRTC, SDP, ICE, RTP and decoding. Folder tests use a real browser directory handle with a controlled picker and permission responses. Android visibility transitions and exclusive-camera errors are induced. Hardware access, physical WhatsApp folders, cellular routing and a live TURN allocation still need the phone trial.

## Recorded evidence

The chat implementation was assembled in a disposable checkout with pairing `413339b97d93bcc06978e941a819f0b560b88112`, UI `ebe057f84482e4218373bb35d68158903a8ed484` and Together `de4089b4bda309cf405ebc2bc0b27f071a5ba6c3`. This is a local compatibility check. The integration owner records the release candidate separately. See the PR for the final reviewed SHA and suite counts.

- The HTTPS production walkthrough used independent 360 px and 412 px mobile Chromium contexts with WebRTC disabled, a temporary pinned certificate and the real Node relay. Each side created and received a sticker. Touch swipe opened a quote. After both tabs closed, the quote and two decoded stickers returned, with exactly one queued text. Both clients stayed unpaired after reload. No page exceptions occurred.
- A touch test that suppressed the browser-generated click immediately after swiping reproduced a missed send. The composer now handles the touch release and consumes any generated click. The same test passed with exactly one quoted reply. The HTTPS check separately requires one visible outgoing row for every text.
- The focused transfer check compared the received WebP with the editor export byte for byte. An Original JPEG matched the source. High reduced a 2,518,180-byte test image to a decodable 798,230-byte JPEG, 1,362 pixels wide.
- [Swipe reply at 412 px](../../../tests/goal-3/chat/evidence/swipe-reply.png) · [Reopened chat at 360 px](../../../tests/goal-3/chat/evidence/paired-chat.png)
