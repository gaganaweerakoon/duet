# Goal 2 · Live files and calls

[PR #10](https://github.com/gaganaweerakoon/duet/pull/10) targets development and depends on [base PR #5](https://github.com/gaganaweerakoon/duet/pull/5). The media implementation and Playwright cases are in `29e076ae6035de1d2525e25b1a9d363b1083f980`. Review the assignment alone with `git diff origin/goal-2/base...HEAD`.

## Test on two phones

Use current Android Chrome in a secure context on both phones, private test data and a trusted Wi-Fi network that allows devices to reach each other. Keep both tabs in the foreground. Use an existing trusted HTTPS test origin or forward a local preview to each USB-connected test phone with Chrome DevTools port forwarding. For the latter, run `npm run build` and `npm run preview -- --host 127.0.0.1 --port 3000 --strictPort` on the computer, forward device port 3000 to localhost:3000 and open `http://localhost:3000` on each device. This serves the app locally. The peers still need direct connectivity.

1. Open **Menu → Live chat** on both devices. On A choose **Create invite**. Privately pass the complete code to B. On B choose **Join with code**, paste the invitation and tap **Create answer**. Back on A paste B’s answer into **Answer code**, then tap **Connect**. Check **Connected · Direct** on both phones. Keep these codes out of logs and screenshots.
2. On A tap **Files → Choose file**, select a test photo, leave **Original** selected and tap **Offer file**. On B open **Files**. Check the filename, MIME type and byte count, then choose **Decline file**. On A tap **Retry**. Accept on B, wait for verification and download. Compare with the original. Use **Clear received** on B and **Clear sent** on A to free the slots.
3. Reverse direction with a large opaque JPEG. Select **High**, read the size and lossy warning, send and check the decoded preview. Repeat with **Choose sticker**, a video, audio and a document. Check that downloaded documents have no embedded viewer. Use **Record voice**, grant permission, speak, **Stop recording**, review and offer. Accept and play the clip on the other phone.
4. Start a video call on A. Decline on B, then repeat and answer. Check both directions with printed text in frame, mute and toggle the camera. During the call, send a multi-megabyte file, accept, close the sheets and exchange text while the percentages advance. Check audio and the observed video statistics. Cancel mid-transfer, retry and accept again. End the call and check both devices’ capture indicators. Start a voice call from B and leave the chat during the call.
5. Deny a permission request and retry after restoring permission. End a call with a prompt outstanding where the browser permits it. Grant it late and check that no old track remains active. Disconnect during a transfer and use **Start over** with fresh codes. The new peer should see an empty Files sheet.

## Wire protocol and limits

- The original channel 0, manual pairing, signaling schema, Peer methods and call controls remain intact. The compact Files entry mounts through the existing feature slot. It dismisses its sheet for an incoming ring. Android Back closes the sheet. Unoffered drafts and unfinished recordings are discarded on close.
- Each Peer creates one ordered, negotiated `duet-media-v1` channel on ID 4. Version 1 peers exchange a hello with matching file and chunk ceilings. A missing compatible hello after six seconds disables offers with an explanation. An isolated channel failure leaves text and calls available. Pair again to rebuild a closed channel.
- Only the offer’s operation ID, attempt, sanitized name, MIME type, kind, size and SHA-256 digest go to the peer before consent. Both ends reject empty files and files above **16 MiB**. There is one slot per direction. A new receive buffer is allocated only on acceptance. Decline and cancel are explicit. Unanswered offers expire after 60 seconds. Progress or receipt stalls time out after 25 seconds.
- Each binary frame carries a 36-byte ASCII UUID, a one-byte attempt, a four-byte big-endian offset and at most 12 KiB of payload. Control messages are limited to 2 KiB. The extension closes if it receives more than 80 small control frames within a one-second window. The byte pump checks bufferedAmount before writing, with a 96 KiB data budget and bursts of up to four frames. During calls it sends at most one frame per 100 ms, slowing to 400 ms under video pressure.
- The receiver checks offsets, lengths and digest before creating the download and sending a verified receipt. A checksum detects changed bytes. It cannot authenticate a peer or establish that the file is safe. Retry keeps the UUID and increments the attempt up to 255. Incomplete files start at byte zero with renewed consent. A repeated offer for an already verified operation returns its receipt without retransmission. The session records up to 256 distinct incoming IDs and their metadata to prevent replay. Re-pair after reaching that limit.
- Originals can contain embedded metadata. High uses the existing JPEG encoder for eligible stills and aims for roughly 500 KB to 1 MB. Results vary. Smaller files, animation, transparency and copies that would grow keep the original bytes. Unsupported images and those with unknown or excessive declared dimensions are download-only. Raster previews check headers up to 256 KiB and allow up to 48 megapixels. Stickers accept PNG, WebP or GIF. Voice recording uses MediaRecorder and stops at roughly one minute.
- Names lose path components, hidden control characters and unsafe punctuation. Common executable or active extensions get a .download suffix. Documents are offered as octet-stream downloads. Reject unexpected files. Preview URLs are revoked on unmount. Session data stays in memory. Leaving clears transfers and closes the feature channel. Files a recipient already downloaded remain on their device.

## Calls

Capture starts from the user's call or answer action. The caller waits for acceptance before publishing. Each request has a generation so a late stream is stopped and an old denial cannot end a newer call. Original tracks go to the sender with no mirroring. Ending detaches tracks, stops capture and cancels statistics sampling.

The panel samples outbound video RTP about every 1.2 seconds. Resolution comes from the encoded frame report where available. The rate uses the change in bytes sent over elapsed report time. Two constrained samples lower the video budget, and six healthy samples with available headroom can raise it. Inputs include CPU or bandwidth limitation, loss, round-trip time and available bitrate where reported. Video caps range from 280 kb/s to 2 Mb/s. Audio parameters are left alone. Unsupported controls fall back to browser behavior. Reported numbers describe this sender and vary with the device and network.

## Reproduce the checks

Use the repository's Node and npm requirements, bundled Playwright Chromium, a free port 3000 and a browser environment that permits WebRTC.

```sh
npm ci
npx playwright install chromium
npm run build
npm test -- tests/live tests/goal-2/media-calls
npm test
```

The untouched base at `33cc12e` built and passed 3 Live tests and all 73 regression tests. Both builds emit the existing Vite chunk-size warning. The focused run at the source commit passed all 20 cases in 3.3 minutes with Node 24.22.3 and Playwright 1.66.1. The PR records the final checked commit, commands and complete suite result.

| Automated evidence | Observed result |
| --- | --- |
| Original and High in opposite directions | No binary data before acceptance. The 97,925-byte original matched the received download. A generated 3,373,699-byte JPEG became 796,172 bytes and decoded at 1501 × 1001 in this Chromium build. |
| Media and safety | An actual MediaRecorder clip played on the receiver. Reopening recreated a revoked preview URL. Concurrent clip and sticker transfers, imported audio, download-only HTML, byte-preserved animation and alpha passed. |
| Failure and recovery | Invalid offers, size ceilings, duplicate offers, cancellation from either end, corruption, busy receiver, blocked buffer, missing receipt, closed channel and a third context after disconnect were exercised. |
| Calls | Both contexts sent text during video and file transfer. Tests cover capture denial, late grants, camera loss, restart, unsupported controls and cleanup. Injecting a CPU limitation into real sender reports reduced the decoded width from a 480-pixel source to 320 pixels while audio stayed live. |
| Compatibility | A separate check paired this feature with the saved unextended base build. File support was unavailable and delivered text and decoded video still worked. |

These are isolated Chromium sessions over real RTCPeerConnection, RTP and SCTP with generated camera and microphone inputs. Tests inject specific failures, including changed bytes, lost receipts and a CPU constraint. Physical phones, real permission prompts, acoustic quality, hardware indicators and difficult network paths remain unverified. This branch uses direct WebRTC with no relay, persistent file history or cross-session resume. Browser codec support, background suspension and Wi-Fi isolation can limit playback or connectivity.
