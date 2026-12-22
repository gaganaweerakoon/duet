# Duet Goal 2 · Pairing and signaling

`leosky-404` · `goal-2/connection` · [PR #6](https://github.com/gaganaweerakoon/duet/pull/6) depends on [base PR #5](https://github.com/gaganaweerakoon/duet/pull/5). Review the connection changes with `git diff origin/goal-2/base...HEAD`.

## Run locally

Use Node 24 and npm. Run `npm ci` once, then **`npm start`**. This builds the app and serves `dist` and the API from one Node process on IPv4 loopback, port 3000 by default. Open `http://localhost:3000` in two separate browser profiles. Check `curl -fsS http://127.0.0.1:3000/api/pair/health` for `{"ok":true}`. To choose another port set `DUET_PORT`. With a current build, `node server/start.mjs` skips the build.

`npm run dev` and `npm run preview` install the same middleware through `vite.config.ts`. Each process has its own rooms. Keep both tabs on one origin. A static-only build still supports manual pairing.

## Private HTTPS for two Android phones

Use a trusted test network with peer-to-peer Wi-Fi allowed. Use a private hostname, a certificate both phones trust and one backend process. Never forward the port from the internet. Keep request body capture, caching and access logs off.

1. In local DNS map `duet.home.arpa` to the test host’s Wi-Fi address. Restrict inbound TCP 8443 to the two test devices. Keep Node on loopback.
2. After `npm ci`, run `DUET_ORIGIN=https://duet.home.arpa:8443 DUET_PORT=3000 npm start`. The origin must match exactly, without a trailing slash. Bare loopback HTTP requests now fail the host check.
3. Save this Caddy 2 configuration as `Caddyfile` outside the repository. Set `DUET_LAN_ADDRESS` to the test host’s specific private interface address first and export it to the Caddy process. Run `caddy validate --config Caddyfile --adapter caddyfile` and `caddy run --config Caddyfile --adapter caddyfile` as the same unprivileged user. Caddy preserves the original Host and Origin to this HTTP upstream.

```caddyfile
{
    auto_https disable_redirects
    skip_install_trust
    servers {
        protocols h1 h2
    }
}

https://duet.home.arpa:8443 {
    bind {$DUET_LAN_ADDRESS}
    tls internal
    reverse_proxy 127.0.0.1:3000
}
```

4. For Caddy’s internal CA, find the data directory with `caddy environ | grep "^caddy.AppDataDir="` and use only `pki/authorities/local/root.crt` from that directory. Verify its SHA-256 fingerprint on the host and phones over a trusted channel. Install that test CA only on authorized test phones. Keep all private keys on the host. With `ROOT_CERT` set to the public root file, run `curl --cacert "$ROOT_CERT" -fsS https://duet.home.arpa:8443/api/pair/health`. Confirm `{"ok":true}` and a trusted connection in Chrome. Stop if the browser shows a certificate warning.
5. After testing, stop both processes, remove the temporary CA from the phones and undo the temporary firewall and DNS entries.

## Phone check

1. In current Chrome on both phones, open the same private HTTPS address and select **Menu → Live chat**. Keep both pages open.
2. Phone A taps **Create quick invite → Copy code**. Share that single code privately with B. If clipboard permission fails, tap the code to select it and copy manually. The first claimant gets the invitation. There is no identity check.
3. Within 2 minutes 30 seconds, B taps **Join quick invite**, pastes the code and taps **Join**. Pasting alone does nothing. Wait for **Connected · Direct** on both. No answer needs to be copied.
4. Send test text each way. Check typing, receipt and delivery. Start a video call, allow camera and microphone when prompted, answer on the other phone, verify both streams and hang up. Repeat for voice. Check that capture stops. Leave Live chat and verify **Disconnected** on the other phone.
5. Try the same code again. It should fail. Create a new one, tap **Cancel pairing** on A and try joining on B. That code should fail too. Pair again with a fresh code. Clear the clipboard after testing.
6. For manual fallback, select **Use manual pairing** during an attempt or scroll to **Manual pairing**. A selects **Create invite**. B uses **Join with code**, pastes the long invite and taps **Create answer**. A pastes B’s answer in **Answer code** and taps **Connect**. Share both codes privately because they contain network details.

## What the server sees

Only setup runs over HTTP. Each action under `/api/pair/` takes a JSON POST with an exact field set. The sole GET is `health`. The app keeps codes and capabilities out of URLs, cookies, persistent browser storage and server logs. Copying puts a code on the device clipboard. Use a trusted server because it handles the WebRTC descriptions and could substitute a peer. The app has no new data channel or message type. The existing Peer controls the direct connection, chat acknowledgments and media.

| Action | Request fields | Result |
| --- | --- | --- |
| `create` | `offer` | A `Duet2.` invite with 192 random bits, an independent 256-bit creator secret and remaining milliseconds |
| `join` | `invite` | The single winner receives the offer, a separate 256-bit joiner secret and time left. The server drops the offer. |
| `answer` | `joiner`, `answer` | Accepts one answer with the matching Duet1 session UUID |
| `poll` | `creator` | Pending join or answer with time left, or one answer read that removes the room |
| `cancel` | `capability` | Either endpoint secret removes the room. Repeating a cancellation is safe. |

- Node generates all bearer values with `crypto.randomBytes`. Claims and reads run synchronously in one process. Rooms expire 150 seconds after creation, even after a claim. Requests check expiry and a five-second sweep reclaims idle entries. Restarting the process loses pending rooms.
- Limits are 128 rooms, 64 simultaneous body reads, 33,000 bytes per JSON body, eight seconds per read and 64,000 bytes per inflated description. The server checks the Duet1 envelope, kind and required SDP markers. The browser performs WebRTC negotiation and final SDP validation.
- A socket address gets 180 requests including health checks and 12 creates per fixed minute. There are at most 1,024 address buckets. Clients behind one proxy share its budget. Forwarded IP headers cannot override it. Each room allows one poll per second. The client normally waits 1.3 seconds between polls, with two network retries after 2 and 4 seconds.
- Cancellation, manual switching and leaving abort polling. Late allocation responses trigger revocation. Cleanup on page exit or network loss is best effort. If a reply is lost after a single-use operation, create a fresh invite. A partner who already submitted an answer might need to cancel or wait for expiry if the creator disappears.
- There is no relay, public discovery, account authentication, message history or offline delivery in this feature. Guest Wi-Fi isolation, blocked local ICE candidates or mobile background suspension can prevent a connection. Manual pairing also needs a direct network path.

## Verification

Source commit `c2b5a686a8ef31828531c8dfe216797fbc2f7b03`. Base `33cc12e8d27c84ddeea5024f9bc7b7b7dc1d0ee1` passed the production build and all three original Live tests. The Vite chunk-size warning is present on both.

Stop any server using port 3000 before testing. The suite starts its own Vite preview of the most recent build.

```sh
npm ci
npx playwright install chromium
npm run build
npm test -- tests/goal-2/connection tests/live
npm test
```

- Node 24.22.3, npm 11.19.1 and Playwright 1.66.1 with mobile Chromium contexts. Build passed. The focused suite passed 19/19, including the three original Live tests.
- The browser tests cover bidirectional delivery and typing, a third browser racing to join, replay, cancel while polling, leave, switching to manual, late allocation, expiry, network loss, retry, manual fallback during an outage, denied clipboard access at 320 px and answer withdrawal followed by a new connection.
- HTTP tests use real browser-generated descriptions and a controllable service clock. Five claims produce one winner. Two simultaneous creator reads produce one answer. Denied reads, mismatched answers, size, rate, capacity and input limits are exercised.
- The production test starts `server/start.mjs` on loopback, checks allowed signaling fields and stops the process after pairing. Both peers deliver text, receive video frames and audio and complete a voice call with zero further signaling requests. The test passed three consecutive standalone runs. Chromium supplies generated media and actual WebRTC carries it.
- `npm start` also passed a local HTTPS smoke test with an ephemeral certificate and loopback TLS proxy. Health worked, a mismatched Host was rejected, and independent 390 × 844 and 320 × 640 contexts exchanged acknowledged messages. Vite dev pairing, chat after unavailable camera access, disconnect and restart passed separately.
- Two separate headless Chromium processes (161.0.8219.4) also paired twice, alternating creators. With clipboard write permission, both received copy confirmation. Each round delivered text and the previous chat stayed out of the next session.
- No physical Android hardware, LAN deployment or Caddy instance was used. The private DNS, certificate trust, clipboard, camera, microphone and direct Wi-Fi checks above remain for device testing.

### Baseline audio timing issue

The first full `npm test` on the source commit finished with 88 passed and 1 failed. In the sandbox audio test at `tests/ui/audio.spec.ts:26`, Playwright found two buttons named **Play audio** after the first player reported `paused === false`. Its label changes asynchronously in the React play handler.

I extracted a clean `git archive origin/goal-2/base`, installed with `npm ci`, built it and ran `npm test -- tests/ui/audio.spec.ts -g 'seek without replying' --repeat-each=12 --max-failures=1` with a fresh preview. Run 1 passed. Run 2 reproduced the same two-button error at line 26 and stopped the repetitions. Both the test and `src/ui/AudioWave.tsx` are byte-identical across the two trees. The owner can stabilize the test by waiting for one **Pause audio** button before the second tap. I left both files unchanged. See [PR #6](https://github.com/gaganaweerakoon/duet/pull/6) for the final commit and full rerun result.
