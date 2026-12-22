# Stage 3 chat integration

Mount Calls({pair}) once for the life of a pairing, including on Home. Mount Chat({pair,active}) in a flex column with min-height zero. Key the tree by pairId and keep it mounted when hidden. The named preview(events) returns a string and ignores unrelated activity. The named exports live in src/paired/Chat.tsx and src/paired/Calls.tsx.

The first checkpoint ships text, pending and failed states, retry, transient gesture routing, preview and batched receipts. Message data contains text and optional reply (original Item.id). Receipt data contains ids and state (delivered or read). Delivery is emitted by the always-mounted header. Reading requires a focused, visible chat and a visible row. The transport owns event durability, deduplication, pending IDs and offline recovery.

Proposed event kinds include message, edit, delete, pin, reaction, typing, receipt, gesture, sticker, file and call. Treat typing, gesture and call as expiring. Chat will adapt to the published pairing branch.
