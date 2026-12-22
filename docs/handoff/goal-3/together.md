# Stage 3 · Listen together and shared activities

[Comparison PR #13](https://github.com/gaganaweerakoon/duet/pull/13) targets `goal-3/base`. Use the pairing owner’s combined Stage 3 build for phone tests. The branch by itself still uses the base’s legacy entry. No package, database migration, credential, cloud service or shared shell change is required by Together.

## Test on two phones

1. Use separate Chrome profiles on two Android phones, one on mobile data and one on a different network. Both need access to the same private HTTPS origin with the relay and database configured. Start with empty profiles. On A, enter a name and tap **Create invitation**. B enters a name and joins with A’s private invitation. Compare the safety codes over a trusted channel before tapping **The codes match** on both. Do not record the codes.
2. Set a mood on A and check B’s avatar in Chats, the conversation header and Us. Change A’s mood offline. Restore connectivity and verify the new mood on B. Leave B on Chats, send exactly `/kiss` from A, then open the conversation on B. Expect one shower, no chat row and no preview. Repeat with `/hug`. Reduced motion uses a still effect and suppresses vibration. Hardware, system policy and browser activation can suppress haptics.
3. In **Us → Notes**, create a note and open it for editing on both phones. Save competing drafts and compare the final text. Next, edit on one phone offline and delete on the other. Reconnect and confirm the deleted note stays gone. In **Bucket list**, rename a plan while the other phone checks it, then reopen it. In **Draw together**, use different inks and orientations, undo your own stroke and clear for both. Reload to check the result.
4. In **Us → Listen together**, paste a single public YouTube Music song URL and tap **Share song**. On B, expand the top strip. Each person decides whether to **Allow YouTube** for that selection. A starts **Play together**. B taps **Join playback** later. Tap again on any device that reports an autoplay block. Compare the timers, seek from B, pause from A and resume from B.
5. Collapse to chat and check that the player remains visible. On a network that supports WebRTC, start a voice call. Expect both embeds to unload, including while the call is minimized. End the call and allow another play gesture if needed. Try backgrounding, reconnecting, changing songs, **Leave on this device** and **Stop for both**. A replacement requires fresh consent. Local leave does not stop the partner.
6. In Settings choose **End pairing** and confirm. Check both devices after reconnecting. Pair again and verify no previous mood, note, plan, drawing, gesture, song or consent is present.

## Playback and privacy

- Only HTTPS links to `music.youtube.com/watch` with one 11-character video ID and optional `si` share parameter are accepted. Playlist, queue, live-page, redirect, malformed and arbitrary URLs are rejected. Only the ID goes into the selection event. A valid link alone cannot establish song status.
- After a separate opt-in on each device, the official YouTube oEmbed response supplies title and channel when available. A channel is not necessarily the performer. Available player metadata is checked again on ready and state changes. Live and premiere flags, non-Music category IDs when present, and recognizable stream, podcast, interview and other non-music titles are refused. Private or blocked embeds report an error. No credentialed song catalog is configured. Public metadata can be missing or misleading, and title heuristics can reject legitimate songs or miss unrelated videos.
- Only the official IFrame API, a fixed YouTube embed URL and a fixed YouTube thumbnail URL are used. No remote HTML from oEmbed is rendered. The iframe identifies the site by origin only and keeps native controls. Google receives network and playback requests and may use cookies. Leave unloads the embed. It cannot undo requests or clear Google’s cookies. YouTube requires visible video. The compact player is 200 × 200 CSS pixels. Expansion keeps the same iframe. No audio extraction, background playback, ad bypass, third-party audio catalog or bundled sample tracks.
- The player unloads on loss of reachability, hidden documents, call interruption, other modal panels and insufficient viewport height. Reopening can require another tap. Track length, region restrictions, ads, buffering, battery policies and browser autoplay rules can affect playback. An acknowledgment describes one device at a point in time. It cannot certify simultaneous audible output.

## Integration contract

Mount Music in flow above the active screen for the lifetime of a pairing. Pass the Shell’s Music route and onOpenChange. Mount Gestures once with active true only for a visible conversation. Mood with own=true is the picker and own=false renders the partner emoji. Together uses onListen to open Music. Remount the tree by pairId. Dispatch `duet:call` with `detail.active` on ring and teardown. Chat routes exact slash commands to gesture events and excludes them from chat history. No Stage 2 activity channel or sample data is needed by the paired components.

| Pair event | Processing |
| --- | --- |
| mood | Latest valid value per side, including explicit clear. |
| notes, plans | Stable add IDs. Ordered field changes keep completion independent of text. Last accepted text wins. Delete removes the target and subsequent edits cannot recreate it. A stale editor keeps its draft to copy. |
| drawing | Final normalized point pairs on pointer-up, up to 400 points per stroke. Only authors undo. A clear changes the board ID so late strokes from the old board are ignored. No network traffic per pointer move. |
| gesture | A hug or kiss expires in transport after 15 seconds. The renderer deduplicates IDs and defers up to eight received effects in memory when chat is hidden. It discards the queue on unpair. |
| musicState | Durable video selection or targeted stop. The select event ID scopes consent and controls, even when the same video is selected again. |
| music | Version 1 commands use Pair’s server-adjusted clock, sequence and track identity. Ordered play, pause and seek commands last 60 seconds in transport. Each side acknowledges its observed phase and timeline. Playing devices refresh approximately every four seconds. Partner status expires after 10.5 seconds. A recent acknowledgment can restore a timeline after its original command expires. |

The player samples every 250 ms. It compares measured position with the server-time target and corrects drift beyond 750 ms, allowing 1.7 seconds between routine corrections. A fresh command can correct sooner. Only one control write and the most recent superseding input are kept in flight. The app does not persist consent or queue disconnected playback commands. With no active peer after timing events expire, reopening retains the selection without a guarantee of the old position.

## Reproduce

Use Node 24, npm and Playwright Chromium. The branch-only feature tests build production modules in an isolated test entry. Integration tests auto-skip until the paired Shell, Chat and Pair exist. The HTTPS runner needs OpenSSL and the combined production build. It starts a loopback Node relay with an in-memory database, adds 90 ms of response delay per relay request and pins a temporary certificate in the test browser. Two cases disable WebRTC. The call case uses WebRTC with a generated microphone. YouTube callbacks in these automated checks are test fixtures.

```sh
npm ci
npx playwright install chromium
npm run build
npm test -- tests/goal-3/together
# Combined checkout
DUET_STUN_URLS='' node tests/goal-3/together/https.mjs
npm run test:paired
node tests/goal-3/ui/legacy.mjs
```

To opt into requests to the real provider, set `DUET_REAL_SONG` to an embeddable public YouTube Music song link and run `npm test -- tests/goal-3/together/music.spec.ts -g 'opt-in real'`. This probe uses the real API and two separate Chromium contexts. The fixture never substitutes for the real provider in that check. Use the phone walkthrough for the final hardware check.

## Verification record

The application code is at [f4bd7d3](https://github.com/gaganaweerakoon/duet/commit/f4bd7d371100138c4971199999bbec7abc3a86e1). [de4089b](https://github.com/gaganaweerakoon/duet/commit/de4089b4bda309cf405ebc2bc0b27f071a5ba6c3) adds two more real-relay tests and the HTTPS runner. The application tree is identical at both commits. The final handoff contains documentation and screenshots only.

| Check | Observed result |
| --- | --- |
| Production builds | Branch and combined builds passed with a Vite warning about the JS chunk exceeding 500 kB. No sample MP3 or seeded chat entry in the paired build. |
| Standalone Together | 12 passed with separate Chromium contexts, test transport and deterministic player callbacks. Covers invalid IDs and frames, denied autoplay, hidden chat, retry, malformed updates, consent, concurrency, interruption and cleanup. |
| Combined Stage 3 | 43 passed, 1 skipped in 4.7 minutes. All 15 Together checks passed. The opt-in real provider check was skipped and attempted separately. |
| HTTPS | 3/3 passed on the real local Node relay. 182 API requests. The first two cases disable RTCPeerConnection. The third establishes a real voice call with generated microphone input, minimizes it and checks both players after hangup. |
| Timing | The HTTPS run measured 4 ms apart after late join, 8 ms after seek and 1 ms after the call. These are single concurrent readings of two deterministic fixture players on one host, not real YouTube or hardware latency. |
| Real provider | Explicit opt-in probe attempted on both clients. Chromium returned `ERR_TUNNEL_CONNECTION_FAILED` for oEmbed and the IFrame API. The Cloud HTTPS proxy returned 403 to curl. No real song playback or hardware drift was verified. |
| Full branch regression | `npm test` on f4bd7d3 completed in 8.5 minutes. 146 passed, 4 failed, 2 skipped. The two skips required the combined app or external opt-in. All 12 standalone Together cases passed. |

The four failures were in existing tests. The following runs are diagnostics, separate from the full result. The unmodified comparison build was `origin/goal-3/base` at `4c68e71`, served on a separate loopback port. No shared assertions or project settings were changed.

| Scenario | Branch rerun with `npm test -- --last-failed` | Isolated base repeats |
| --- | --- | --- |
| `tests/goal-2/messaging/recovery.spec.ts:29` missing overdue item after reload | Passed. Also passed three focused repeats. | 8/8 passed. Initial failure not reproduced. |
| `tests/messaging/thread.spec.ts:115` keyboard edit and reaction after reload | Passed | Failed 1 of 3 |
| `tests/ui/audio.spec.ts:3` two matching Play audio buttons | Failed | Failed 1 of 8 |
| `tests/ui/schedule.spec.ts:3` pending message after reload | Passed | Failed 3 of 5 |

The combined checkout was disposable and unpublished. For the paired suite it used Together `de4089b`, UI `f93a692`, Chat `d3605e0` and Pairing `413339b`. The first three-case HTTPS run used the same Together, UI and Chat sources with Pairing `e485af2`. A second disposable checkout of `integration/stage-3` (`8886932`) with Together `de4089b`, UI `4f53e29`, Chat `4d69c5a` and Pairing `413339b` passed the build, 3/3 HTTPS tests again (175 API requests) and the integration owner’s candidate test (1/1). No integration or protected branch was changed.

### Sanitized captures

Generated names, note text, strokes and song ID are from the test run. The consent capture precedes any media request.

[Us, 360 px](../../../tests/goal-3/together/evidence/us-360.png) · [Notes, 412 px](../../../tests/goal-3/together/evidence/notes-412.png) · [Drawing, 320 px](../../../tests/goal-3/together/evidence/drawing-320.png) · [Consent, 412 px](../../../tests/goal-3/together/evidence/consent-412.png)
