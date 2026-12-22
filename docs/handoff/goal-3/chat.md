# Stage 3 chat integration

Mount Calls({pair}) once for the life of a pairing, including on Home. Mount Chat({pair,active}) in a flex column with min-height zero. Key the tree by pairId and keep it mounted when hidden. The named preview(events) returns a string and ignores unrelated activity. The named exports live in src/paired/Chat.tsx and src/paired/Calls.tsx.

The first checkpoint ships text, pending and failed states, retry, transient gesture routing, preview and batched receipts. Message data contains text and optional reply (original Item.id). Receipt data contains ids and state (delivered or read). Delivery is emitted by the always-mounted header. Reading requires a focused, visible chat and a visible row. The transport owns event durability, deduplication, pending IDs and offline recovery.

Proposed event kinds include message, edit, delete, pin, reaction, typing, receipt, gesture, sticker, file and call. Treat typing, gesture and call as expiring. Chat will adapt to the published pairing branch.

The pairing checkpoint e69bf0e now provides upload, download and removeFile. Photo, voice, video, audio and document events use file. Stickers use sticker. For read indicators, a receipt has data.state equal to read and an array data.ids. A reply stores only the original Item.id. The call overlay will emit duet:call with detail.active. Durable callLog is caller-authored with data {id, video, outcome, seconds} and a server timestamp on the event. Outcomes are ended, declined, canceled, missed, busy and failed. The signaling kind is call and expires. The media stream uses WebRTC only. For optional TURN, expose a stable async iceServers() on Pair returning short-lived RTCIceServer[] from an authenticated endpoint. No TURN secrets in static assets.
