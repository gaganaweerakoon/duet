# Pairing · Stage 3 contract

Import `usePair`, `Pair`, `Item`, `FileRef`, `MAX_EVENT_BYTES` and `MAX_FILE_BYTES` from `src/paired/pair.ts`. Mount one hook in Shell. The hook uses the same-origin relay endpoints on Vite, Node and Sites.

- Stable methods. Missing strings are empty. `send(kind,data)` resolves to a stable string ID when locally queued (transient sends require connectivity). Check pending and failed flags for delivery to the server. Handle rejected promises for invalid data and storage failures. Data is JSON, up to 64 KiB including kind. Validate incoming `unknown`. `now()` returns server-adjusted milliseconds.
- `typing`, `gesture`, `call`, `signal` and `music` (including colon, dot, dash and underscore subtypes) are short lived. Use `callLog` and `musicState` for durable summaries. Other kinds persist. Transient items have an absolute `expires`. Do not persist received gesture effects.
- `upload(blob, signal?)` returns an opaque string. Use `download(ref, signal?)` and sender-only `removeFile(ref)`. Each file up to 16 MiB. Budget 64 MiB per pair, 30 days maximum. Use standard browser image, audio, video, PDF and document types. Unknown binary uses application/octet-stream and must be treated as a download.
- Share the raw invitation privately or use a URL fragment `#invite=<code>`, never a query parameter. Clear fragments immediately with replaceState. Join only from explicit confirmation. Compare `verification` privately before exchanging content. Waiting expires in 5 minutes. Cancel and confirmed unpair both use `unpair()`. Show `unpairPending` until online confirmation.
- Calls can use stable async `pair.iceServers()` after user intent. Default STUN is `stun:stun.cloudflare.com:3478`. Override with comma-separated `DUET_STUN_URLS` or an empty string. Optional `DUET_TURN_URLS` plus a server-only `DUET_TURN_SECRET` (at least 32 characters, shared with an owner-operated coturn REST service) add 10-minute credentials. No TURN service is provisioned. A STUN server cannot relay a blocked call.

## Run the candidate

Use the combined `integration/stage-3` checkout for an application trial. The pairing-only branch keeps the Stage 2 entry for comparison. The production entry comes from the UI workspace. The candidate combines all four heads above [Stage 2 #11](https://github.com/gaganaweerakoon/duet/pull/11). Component reviews target `goal-3/base` for comparison only.

**Prebuilt ZIP.** Extract the archive and run `npm start` with Node 24 from the extracted folder. It has no runtime install step. Open http://localhost:3000 in two separate browser profiles. Tabs in the same profile share one device credential. The server listens only on loopback. Set `DUET_PORT` to another free port if needed. Use a private absolute path outside the static folder for `DUET_DB`. The default is `~/.duet/pairs.sqlite`. Node runs its additive migrations and retains state across restarts. Keep the database, WAL and backups private.

**Source checkout.** Use Node 24, Chromium and npm. The standard integrated suite runs the isolated old entry and the new paired entry in sequence. The latter uses a separate loopback server on port 3162 with an in-memory test database. The old tests use port 3000. Free both ports first. The test suite never needs a production database.

```sh
npm ci
npx playwright install chromium
npm run build:worker
npm test
```

For separate runs use `node tests/goal-3/ui/legacy.mjs` and `npm run test:paired`. Filter the latter with `-- pairing` for the service, integrated entry and TLS recovery tests. The controlled TLS test uses OpenSSL, isolated Chromium contexts and two loopback-only CONNECT gateways. It checks distinct source addresses at the TLS listener and changes one on reconnect. This simulates a network change locally. A carrier trial still requires separate physical networks. It starts and restarts a real Node child process behind a test-only loopback TLS terminator. No browser or device credentials are required.

To verify the release module locally, install the MIT-licensed Miniflare emulator in an ignored tooling directory. It runs workerd and D1 outside the application dependency tree. The command below creates test-only TLS endpoints and synthetic call tracks. It never provisions a Cloudflare resource.

```sh
npm install --prefix emulator.local --no-save --no-package-lock miniflare@4.20260730.0
DUET_WORKER_BROWSER=1 DUET_WORKER_CALLS=1 node tests/goal-3/pairing/worker.mjs
```

Use `npm run package:stage3` on a clean integrated checkout with the `zip` utility installed. The command builds the client and Worker, then prints the versioned archive path in `artifacts.local`. It packages only the static output, runtime files, SQL, instructions and portable Worker. It excludes the owner's hosting configuration, test databases, credentials and fixture entry.

For the optional full file and event budget check, run `DUET_WORKER_LIMITS=1 node tests/goal-3/pairing/worker.mjs`. The emulator uses generated opaque data and an ephemeral database. The client bundles the styles together and imports the paired feature module after setup. On a failed download the reload action retains the pairing.

## Owner-operated HTTPS

**Existing private Sites Worker.** Use the owner’s configured checkout and preserve the current project identity, privacy settings and D1 binding named `DB`. Check the binding and migration history and back up the existing database first. Run the following from a fresh candidate checkout containing the owner's existing, untracked `.openai/hosting.json` for a Worker with no static entry. Use a clean output directory.

```sh
npm ci
npm run build -- --outDir dist-client
node server/build-site.mjs dist-client
```

The result contains `dist/server/index.js`, `dist/drizzle` and the existing hosting manifest. The portable ZIP includes the equivalent module and migrations in `worker/`, without any project identity. Use the normal private Sites review and migration process. Keep `0000_pair.sql` in the chain. Apply only missing migrations, in order, once. `0001_relay.sql` adds separate tables. `0002_event_budget.sql` adds counters, backfills them and maintains them with triggers. Never replay the ALTER statements. The release Worker handles both static files and `/api/v3/`. A static-only upload cannot deliver messages. A second account needs private access from the owner before the two-account trial. No release or audience change is part of this handoff.

**Self-hosted Node alternative.** Use a trusted TLS reverse proxy on the same machine. Set `DUET_ORIGIN` to the exact external HTTPS origin without a trailing slash. Forward all paths to the loopback listener, preserve Host, Origin and the device header, disable API caching and request body/header logging, and allow at least 351,000 bytes per request. Use one durable Node instance with its own private database. Example for an owner-controlled hostname with existing DNS, TLS and private access controls, substituting the actual hostname for the reserved example domain.

```sh
DUET_ORIGIN=https://duet.example DUET_PORT=3000 node server/start.mjs
```

```caddyfile
duet.example {
  reverse_proxy localhost:3000
}
```

Use one origin per trial. Moving to a different hostname or browser profile loses access to the local device credential. Do not clear site data before ending a pairing. A remaining partner can revoke a lost phone. Losing both devices has no self-service recovery.

## Storage, delivery and limits

- Invitations contain a random pair ID and 256 random secret bits. Browser Web Crypto HKDF-SHA-256 derives separate claim material, a non-exportable AES-256-GCM key and a short comparison value. The secret stays on the phones and in the private invitation. Anyone with a live invitation can win the claim. Compare safety codes on a trusted channel. This is a possession check, without account authentication or an independent end-to-end security audit.
- Each phone generates an independent random 256-bit device token before contacting the server. Credential and claim lookups use SHA-256 digests. The service sees the device token in the request header, claim material during enrollment, routing identifiers, ordering, presence, timing, lengths, file MIME, expiry classes and network metadata. Stored names, event content and attachment chunks are ciphertext. AES-GCM uses fresh random 96-bit IVs and authenticates the role and event ID or file ID, chunk number, MIME and size. The server validates allowed MIME declarations and lengths. It cannot inspect encrypted bytes for malware or guarantee the true file format.
- IndexedDB contains the bearer credential, a usable non-exportable key, sealed names/history and the sealed outbox. A pending invitation also retains its secret until completion. Anyone controlling the browser profile or same-origin code can access readable content. Profile preferences, scheduled drafts, reusable stickers, downloaded copies and local backgrounds have separate storage. Scheduled texts can be readable locally. The browser and a compromised endpoint are outside the encryption boundary. Third-party players and ICE providers can see network metadata when invoked.
- An atomic claim binds the second credential. Retries use the same device and event IDs. A lost response cannot overwrite a claimed pair or double-increment the sequence. Each sync reads up to 20 events beyond the last cursor. The cursor advances atomically with durable ciphertext. Signals expire after 7 seconds for typing, 15 for gestures, 45 for calls and 60 for music. The browser excludes them from its durable history. Storage failure freezes the saved cursor while current incoming updates remain usable.
- A durable send is queued locally first. Server acceptance gives a sequence and server timestamp. The sender caches the acknowledged ciphertext atomically with outbox removal, even if closed before its own echo. Only a received sync page advances the cursor so an intervening peer update is still retrieved. The chat owner sends separate delivery and read receipts. A connected idle tab polls less frequently, and offline retries back off to 30 seconds. Delivery can resume when a device returns. There is no background push, guaranteed deadline or guarantee the recipient saw an update.
- Unpair clears the local key, history and outbox together. Offline it retains only the pending revocation and credential. The request still needs connectivity. Server revocation deletes both device bindings, events and file chunks in one transaction. The returning peer revalidates before flushing writes. Previously saved copies, inaccessible offline phones and infrastructure backups cannot be erased remotely.
- Caps per pair are 10,000 retained events or 16 MiB of encoded event bodies, 256 files and 64 MiB of file data. Global caps are 128 pairs, 64 MiB of encoded events and 128 MiB of file data before encryption and base64 overhead. Outboxes hold 128 events. Uploads use 256 KiB chunks. Incomplete files expire after 30 minutes, complete files after 30 days and durable events after 90 days. Reads exclude expired records immediately. Physical deletion uses bounded sweeps during service traffic, so an idle database can retain expired ciphertext until traffic resumes. Old browser caches are pruned on reopening.
- Rate limits include 12 creates and 30 joins per source per minute, 180 sends and 12 ICE lookups per device per minute and 40 upload starts per pair per minute. A reverse proxy can make different users share one IP budget. The service is intended for one couple. Two constantly open idle foreground tabs polling every three seconds use roughly 57,600 sync requests per day before writes, retries and assets. Busy usage can exhaust free quotas. Check the owner's actual request, row read/write and storage meters before extending a trial. No automatic paid fallback is configured.

## Two-phone acceptance check

1. Use current Android Chrome with two fresh profiles on different networks, for example mobile data and home broadband. Both open the same authorized HTTPS origin. A enters a test name and creates an invitation. B enters a name and reviews the privately shared code or fragment link, then chooses **Confirm and join**. Try the same code on a third browser and expect rejection. Compare the safety code privately on A and B before choosing **The codes match** on both.
2. Open each other’s chat. Exchange messages and check receipt changes when the receiving chat becomes visible. Create a WebP in **Stickers**, save it, tap to send, then swipe the received sticker to reply. Exchange a sticker in the other direction. Close and reopen both browsers. The same conversation and quote should return without another invitation.
3. Disable data on B while the app stays open. Send a message there and another from A. Restore B’s connection and check both messages arrive once. Change a mood, add and edit a Note in **Us**, share a direct YouTube Music song link, allow the player separately on each phone and try play, pause and seek. A blocked embed must show an unavailable state.
4. Start a video call, grant capture only on request and answer on B. Minimize it, navigate, return and end it. Confirm device indicators clear. Signaling uses HTTPS. Media uses WebRTC and can fail across restrictive networks without TURN. Text and attachments do not depend on a WebRTC path.
5. Take one phone offline. Use **Settings → End pairing → End pairing for both** on the other phone. Reconnect the offline phone and check both return to onboarding. Also try initiating unpair offline and observe the pending state until reconnect. Create a new pair and check the previous conversation, files, notes and scheduled sends do not return. The independent sticker library and appearance preferences can remain.

### Additional phone checks

- In chat, try a long name and rotate with the keyboard open. Test Android Back with a sheet open, change themes and check that the composer stays visible. React, edit, pin and search. Send a scheduled message with Duet open after its due time. Verify delivery and read indicators with the other chat closed and open.
- Import accessible WebP files from the Android file picker twice. Verify deduplication, favorites, animated playback and one send per tap. Use folder sync only if the browser offers a directory picker and the owner explicitly grants access. Revoke the grant and check the manual fallback. Duet cannot read private WhatsApp storage.
- Send a photo at both quality settings, a video, a document and a voice recording. Accept the large file on the other phone and compare the original with the source. Try canceling and denying microphone access. Make an audio call, then a video call while listening. Check mute, camera switch, call interruption and playback recovery. Record whether TURN was available.
- Add a plan, draw from both phones, delete a Note and reopen. Send `/hug` and `/kiss` while the receiving chat is closed. Return once and check effects stay out of history and search. Enable reduced motion and repeat.
- Use disposable content only. Record browser versions, network types, call results and failed steps. Leave invitation codes, safety codes, device headers, uploaded files and personal content out of logs and screenshots.

## Verification and field limits

- [Pairing #15](https://github.com/gaganaweerakoon/duet/pull/15) passed seven service and HTTPS tests. The restart test reproduced a missing local send on the previous version. It now blocks sync after acceptance, reloads, verifies the cached send, restores sync and checks the earlier peer update appears in order. A separate test checks three encrypted file chunks and two durable event bodies after decoding their storage encoding.
- The first combined run at `04a4fb4` passed 55 Stage 3 tests, with the opt-in live player check skipped. Two separate live attempts failed to reach the official iframe and oEmbed endpoints with a proxy tunnel error. The timing, consent, call interruption and error tests use a deterministic player. There is no verified real song playback or guarantee that a given link is a song.
- The first legacy run exposed delayed audio labels, a low-contrast color transition, an interrupted local save and a fast reload losing the chat route. The original test assertions remain intact. The focused run passed 18 checks. An additional 24 fast reloads followed by browser or in-app Back passed after moving direct chat history setup to entry initialization.
- [Integration #16](https://github.com/gaganaweerakoon/duet/pull/16) records the release SHA, final suite results and package checks. Match the full commit in README.md to that review. For a clean rebuild, check out that SHA, run `npm ci`, then `npm run package:stage3`.
- These are controlled browser and local runtime checks. Physical phones, independent carrier and Wi-Fi networks, real TURN, private Site deployment, live YouTube playback and a two-account trial require the owner's environment.

## Integration inputs

The candidate starts from Stage 2 [#11](https://github.com/gaganaweerakoon/duet/pull/11) and plan commit `4c68e713d8b4accae1f032269c15d0fa161732ec`. The four component revisions below were combined on `integration/stage-3`. Only the integration branch targets development. Keep the component reviews open for comparison.

| Component | Included source revision | Review |
| --- | --- | --- |
| Pairing | `49ff480e0e4415fae71c25c7e3629edb74f9a6e0` | [#15](https://github.com/gaganaweerakoon/duet/pull/15) |
| Chat | `7e890f851546d7ead8855dad3f2ca2a5473e291a` | [#14](https://github.com/gaganaweerakoon/duet/pull/14) |
| Together | `310db19d5b992ba5644017eb6996941ec8dc8809` | [#13](https://github.com/gaganaweerakoon/duet/pull/13) |
| UI | `7c0e72fafc0ea50bd211621a5f8c2f62511276c3` | [#12](https://github.com/gaganaweerakoon/duet/pull/12) |

For additional HTTPS verification on the combined source, use the following commands after the build. The first command runs the Worker module and D1, including file boundaries, mobile sessions without WebRTC and a separate call with Chromium capture sources. The remaining checks run production Node behind temporary TLS terminators. The shared listening check uses a deterministic player with real relay messages.

```sh
DUET_WORKER_LIMITS=1 DUET_WORKER_BROWSER=1 DUET_WORKER_CALLS=1 node tests/goal-3/pairing/worker.mjs
node tests/goal-3/chat/phones.mjs
node tests/goal-3/together/https.mjs
```
