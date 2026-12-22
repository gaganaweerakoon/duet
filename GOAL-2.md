# Duet · Goal 2 · Two people using the same conversation

Goal 1 is integrated on development. This round starts from the tested Live chat implementation on `goal-2/base`. The next round is for integration, Android debugging and release checks. Deliver working logic and automated proof now. Keep the existing design and add only controls needed to use each new capability.

## Start and finish

Use a fresh checkout. Fetch origin and read this file with `git show origin/goal-2/base:GOAL-2.md` even if GitHub initially shows the old main branch. Check the authenticated login with `gh api user --jq .login` or the GitHub connector. Match case-insensitively. If an account is shared, use its uniquely preassigned checkout with confirmed write access. Resolve any identity conflict before writing. Never pick an unclaimed role by guessing.

| GitHub login | Branch | Deliverable | Exclusive paths |
| --- | --- | --- | --- |
| leosky-404 | `goal-2/connection` | Pairing and signaling | `src/live/Pairing.tsx`, `src/live/connection/**`, `server/**`, `vite.config.ts`, `package*.json` |
| pricklyDev | `goal-2/messaging` | Reliable live conversation | `src/live/Live.tsx`, `src/live/messages/**`, `src/messaging/**` |
| chakablast812 | `goal-2/media-calls` | Binary transfers and live calls | `src/live/peer.ts`, `src/live/features/media/**`, `src/media-calls/**` |
| weerakoonchetheka-dot | `goal-2/experiences` | Synchronized activities | `src/live/features/us/**`, `src/experiences/**` |

Each owner also has `tests/goal-2/<branch-suffix>/**` and `docs/handoff/goal-2/<branch-suffix>.md`. Use the exact suffix after the slash, for example `media-calls`. No new packages outside the connection role. Keep existing tests intact. Do not commit private invites, IPs, secrets, real media, personal messages, generated build output or browser traces.

1. Switch to your existing remote branch. Confirm it contains the base with `git merge-base --is-ancestor origin/goal-2/base HEAD`. Do not reset another contributor's work.
2. Read README and the three files in `src/live`. Use `npm ci`, `npx playwright install chromium`, `npm run build` and `npm test -- tests/live`. Use a free port 3000. The tests serve the production build. Rebuild after source changes. Use a test browser and network that allow WebRTC.
3. Budget about 30 minutes to reproduce the baseline, 2 hours to complete the two-peer path, 60–90 minutes for edge cases and 45–60 minutes for regression tests and handoff. Work to acceptance criteria. Never wait out the clock.
4. Push only your assigned branch. Open one PR into **development**. Link the open or merged base PR from `goal-2/base`. Until the base lands, the PR may include its changes. Show your own delta with `git diff origin/goal-2/base...HEAD`. Leave all merges, publishing and branch protections to the owner.

## Shared contract

The default chat with Mira is a sandbox. Start from **Menu → Live chat** on two pages. Preserve the manual invitation fallback and the existing delivered, typing, voice and video paths. Each new capability must be reachable here on its own branch, without any other branch installed.

- Channel 0 (`duet-v1`) carries existing validated signals. Keep its shape, semantics and the public Peer API backward compatible. No new kinds on channel 0. Keep the peer reference stable during an open session. Use a dedicated ordered channel for each new protocol via `peer.pc.createDataChannel(label, { negotiated: true, ordered: true, id })` once at each end. Use IDs 2 for messaging (`duet-messages-v1`), 4 for transfers (`duet-media-v1`) and 6 for shared activities (`duet-us-v1`). Do not use another owner's channel.
- Live.tsx automatically mounts default React exports at `src/live/features/*/Panel.tsx` with props `{ peer: Peer }` while connected. Media and Us each render one compact entry and their own accessible sheet. Preserve both slots and Pairing's props in Live.tsx. Do not replace handlers on the base peer. Use event listeners with cleanup.
- Feature channels exchange a versioned hello before new actions. Disable unsupported operations with an explanation if the peer lacks the capability. Keep base text and calls working. Do not send the same message on two channels. Bound frame size, queues and memory. Validate untrusted data at runtime. Deduplicate by stable operation ID. Close feature channels, release resources and remove timers on exit.
- Keep actual shared content separate from seeded demo data. Use opt-in local persistence with clear/reset for anything retained across sessions. No history replay to an unknown peer. Keep logs free of message content and codes. No UX claims of verified identity, permanent deletion, lossless transcoding or guaranteed delivery. No analytics or paid services.

## 1 · Connection · leosky-404

Build a small self-hostable signaling service so two people can pair without relaying two long strings. Use a same-origin Node service and a documented dev proxy or integrated static server. Keep the frontend working when the service is absent. Pairing already receives `connect(step, code?)`, `out`, phase, errors and restart. Use invite, join and finish to carry the existing SDP exchange. Do not change the peer protocol.

- Issue a single-use high-entropy invitation and a separate creator capability. Support copy/paste on Android. Require explicit join and a clear cancel path. Use built-in secure randomness. Keep capabilities out of URL logs. Allow exactly one joiner. Restrict answer retrieval to the creator.
- Keep only temporary signaling state in memory. Expire within five minutes, consume once, remove on cancel and clean up abandoned entries. Limit requests, body sizes, active sessions and poll rate. Reject duplicate joins, unauthorized reads, invalid origins, malformed input and oversized payloads without exposing data.
- Surface expiration, network loss and service unavailability. Abort stale polls on restart, unmount or manual pairing. Include a reproducible HTTPS deployment recipe, health check and one-command local start. Do not expose the service publicly.
- **Proof**. Two independent browser contexts connect and exchange a message without manually copying an answer. Test a racing third client, expired and replayed invites, cancellation, denied reads and server outage with manual fallback. Verify that application messages and media never traverse signaling.

## 2 · Messaging · pricklyDev

Build reliable two-way conversation logic with an opt-in local history. Keep the existing manual session ephemeral by default. Preserve the call lifecycle, pairing component and feature panels.

- Implement stable IDs, ordering, sent, delivered and read receipts. Read requires a visible foreground conversation and the relevant message in view. Include reply references, edit and deletion by the original sender, emoji reactions, pinning and local search with jump-to-result.
- Use IndexedDB for optional history and a bounded outbox. Distinguish queued, sending, acknowledged and failed. Implement offline retry with backoff, retry now, cancellation, scheduled send and due-on-reopen. Never dispatch a previous session's queue without explicit confirmation of the intended recipient on both devices. No automatic history disclosure.
- Handle out-of-order receipts, concurrent edits and duplicates. Preserve tombstones so late events cannot revive deleted content. Keep drafts on send failure. Implement a clear-data action. Validate message lengths and safe HTTP(S) links. Never fetch unknown URLs in the background.
- **Proof**. Two contexts send simultaneously, read after refocus, react, edit, pin and delete. Demonstrate delayed ACK, duplicate retry, reload, pending schedule, cancellation, storage failure and reconnect without unintended replay. Verify fallback against an unextended peer.

## 3 · Media and calls · chakablast812

Implement actual file exchange over the existing connection. Keep camera/microphone access user initiated. Preserve the Peer constructor, public methods, media consent boundary and teardown behavior.

- Send photos, clips, audio, voice recordings, stickers and documents. Reuse the existing picker and encoder utilities where possible. Offer explicit acceptance with filename, type and byte size before transfer. Support original bytes or an optional High image copy targeting roughly 500 KB to 1 MB. Keep smaller originals. State clearly when compression is lossy. Preserve animated and transparent originals.
- Implement bounded chunks, backpressure, progress, cancellation, corruption detection, timeout and retry. Enforce a documented file limit on both ends. Sanitize names and never render active documents inline. Provide playable previews or a safe download and release object URLs. Keep text responsive during transfer.
- Use real sender statistics for adaptive video when supported. Deprioritize file transfer during calls, preserve audio, handle device denial and release late streams. Keep the outgoing video unmirrored. Report observed resolution and bitrate without promises about competing apps.
- **Proof**. Compare sent and received bytes for an original, decode a compressed image and play a received voice clip. Exercise decline, oversize metadata, interrupted transfer, simultaneous text and video, late permission resolution, call restart and track cleanup on both peers.

## 4 · Shared activities · weerakoonchetheka-dot

Turn the local activities into joint state on the live connection. Use the existing controls and assets. Keep shared actions within the session unless both people opt into restoring a saved snapshot.

- Synchronize a mood per person, thinking-of-you, hugs and kisses with optional haptics, shared notes and bucket list items. Support add, edit, delete, complete and reopen. Use optimistic actions, unique IDs, deterministic conflict handling and a safe snapshot exchange. Avoid replaying haptics on restore.
- Stream bounded normalized drawing strokes on different-sized canvases. Coalesce moves, preserve the last point, separate stroke authors, support own-stroke undo and coordinated clear. Recover after panel reopen or a missed update.
- Synchronize bundled music by track ID, play, pause, seek and drift correction. Respect browser autoplay restrictions. Joining requires a user gesture. Stop on exit. No third-party music APIs or remote media URLs.
- **Proof**. Both contexts converge after concurrent edits, duplicate operations, delete-versus-edit and snapshot restore. Verify drawing at two screen sizes, opt-out of vibration, late audio join, seek and cleanup. Verify no activity is sent to another session.

## Merge gate and next round

Each PR must include a successful production build, focused two-context tests, the complete Playwright result, any pre-existing failure reproduced on the base, precise phone steps and known limits. Use generated fixtures and real RTCPeerConnection transport. Simulated devices are fine for automated tests. Label hardware results separately. Include the source commit and evidence in the PR. Fix owned regressions before handoff.

The owner reviews the base PR with one independent approval and merges it with a merge commit. Integrate the four approved branches into development in connection, messaging, media, experiences order. Run the combined tests and try two physical Android phones on trusted Wi-Fi. Pair, send both ways, disconnect and recover, send a photo during a call, edit a note together, end the call and check device indicators. Only then consider a reviewed release to main. Production authentication, offline server delivery, internet relay coverage, native push and security review remain outside this prototype.

## One prompt for all four sessions

```text
/goal Work on https://github.com/gaganaweerakoon/duet. Read GOAL-2.md from origin/goal-2/base first. Match your authenticated GitHub login to exactly one assignment, then switch to that existing goal-2 branch in an isolated checkout. Implement your entire logic scope in the working Live chat using the file boundaries and protocols in the plan. Budget roughly 4–5 hours for implementation, failure handling and tests. No UI redesign, fake success, paid services or production data. Prove the feature with two isolated peers, run the production build and full regression suite, fix your regressions and record evidence. Push only your assigned branch and open one PR to development naming the base PR dependency. Never merge, deploy or modify protected branches. Finish with the PR link, commit, test results, two-device steps and honest limitations. Stop early only for a concrete blocker after exhausting safe alternatives.
```
