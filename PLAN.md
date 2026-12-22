**Current assignment** — [Goal 2 · Live application logic](GOAL-2.md). The Goal 1 plan below is retained for reference.

# Duet · Goal 1

**Morning target** — four independently runnable, tested pull requests for one Android-first prototype. All work starts from the same snapshot of the Duet web app. The owner will review and integrate after all four handoffs. The existing release stays available during the sprint.

## Start here

Read [README](README.md), [the design references](docs/design/), `src/main.tsx`, `src/model.tsx` and `tests/flows.spec.ts`. Start with the real app in this repository. A person should be able to open a single chat, reply to a photo, send a recording, try a call, plan a date together and return without losing their place. All experiences use sample data and local storage.

### Assignment and exclusive write paths

Identify the authenticated GitHub login with `gh api user --jq .login` or the GitHub connector. Compare case-insensitively. Each person runs one Astra session. Use a separate checkout for each session. If the account is shared, use the uniquely assigned preselected agent branch in an isolated checkout and confirm the writer has access. If the account and assigned branch conflict, or neither uniquely identifies a role, stop before editing and request the assignment. Never choose the first open role.

| GitHub login | Existing branch | Role | Existing files you own | New source directory |
|---|---|---|---|---|
| leosky-404 | `agent/ui` | UI | `index.html`, `src/main.tsx`, `src/common.tsx`, `src/More.tsx`, `src/index.css`, `src/duet.css`, `src/components/ui/**`, `public/manifest.webmanifest` | `src/ui/` |
| pricklyDev | `agent/messaging` | Messaging | `src/Chat.tsx`, `src/model.tsx` | `src/messaging/` |
| chakablast812 | `agent/media-calls` | Media and calls | `src/Media.tsx`, `src/Calls.tsx` | `src/media-calls/` |
| weerakoonchetheka-dot | `agent/experiences` | Shared experiences | `src/Us.tsx` | `src/experiences/` |

Each role also owns `tests/<slug>/**` and `docs/handoff/<slug>/**` where slug is the branch suffix (ui, messaging, media-calls or experiences). Import your own scoped CSS or CSS modules inside your own entry point. Keep all other paths unchanged, including lockfiles, dependencies, shared tests, build settings, brand assets and this file. Avoid repo-wide formatting. No separate app, disconnected demo route, paid API, telemetry, new backend, credentials or real personal data.

### First 20 minutes

1. Verify the remote is `gaganaweerakoon/duet`. Fetch origin. Switch to your **existing** branch, tracking it if needed. Check your worktree is clean and `git diff origin/development...HEAD --stat` is understood. Resume your own prior work if present. Never discard another person's edits.
2. Use Node 22.12+ and npm. Run `npm ci` if needed, then `npm run build`. Run the app with `npm run dev`. Check the baseline on a phone viewport. Use the existing Playwright tests to understand the accessible labels and gestures. Record any pre-existing failures.
3. Make the first working vertical slice early. Commit and push incremental checkpoints to your exact branch. Open a single draft PR into `development` after the first working slice and update that same PR. Use a new PR only if none exists. Never push to shared branches, merge, auto-merge, deploy, change permissions, force push or edit another branch. Do not wait for another agent to ship.

### Shared contracts

- Keep the existing React, TypeScript, shadcn/ui, Tailwind v4, Geist and Lucide stack. Use the existing semantic colors, white incoming and mint outgoing on sage by default, with dark and OLED variants. Use 48 px tap targets where possible, readable text, visible focus, labeled icons, reduced motion and safe bottom padding. Preserve one-handed access. No contact list, location sharing, screen sharing, streaks, daily prompts or unsolicited features.
- Use the existing route names, payloads and public exports. Preserve `go(name, value, replace)`, `back()`, `home()`, `jump(id)`, `focus()`, `useDuet()`, `useSrc`, `saveBlob`, `useTimer`, all component props and the current view registry. Use nested local state for new subviews. Maintain Android Back, Escape and visible dismissal. Chat remains mounted under overlays. Avoid double history pops.
- The UI owner controls all of More.tsx, including actions, search, schedule and settings. Messaging owns the thread, composer and underlying behavior. UI preserves the current action names and calls existing model methods. Messaging keeps their signatures, DOM anchors, CSS hooks and behavior compatible. Preserve #message, .message, .quote, .reaction, .timeline and the tested accessible names. Ensure shared CSS still works on unchanged screens. Only UI changes global CSS. Keep new feature styles scoped.
- Preserve the existing DB, Msg, Payload, Kind, Stroke and context shape, IndexedDB keys and reset semantics. Any addition by Messaging must be optional, backward-compatible and safe on older records. Other roles use functional patch updates for shared data. Keep new temporary controls local. No second database or migration required by another branch.
- Media and experiences send through the existing send(payload) flow. Correctly distinguish file keys returned by saveBlob from temporary blob URLs. Reuse the current photo, video, round, sticker, file, audio, art, song and call kinds. Keep once/opened behavior. Preserve captions, reply IDs, durations, track names and call history summaries. Keep shared media legible against all themes.
- Show simulation labels wherever a user might assume actual delivery, security, device pairing, joint presence, push, live calls or remote playback. Only request device permissions on explicit actions. Always provide a sample or a useful alternative when permission is denied. Use locally bundled assets. Keep real files out of Git and PR evidence.
- A cross-role change is a handoff note with the proposed interface and a working local fallback. Your PR must run against the starting snapshot without importing anything from a sibling branch.

## Work budget

Plan for roughly four to five hours of useful work. These times are planning estimates. Complete the acceptance checks before taking stretch work. Never wait out the clock or sacrifice a stable handoff for a stretch feature.

| Elapsed | Milestone |
|---|---|
| 0–20 min | Verify ownership, build, inspect the current flow, capture baseline |
| 20–90 min | Ship the primary end-to-end interaction on your branch, open draft PR |
| 90–175 min | Complete the other required flows, wire persistence and recovery |
| 175–225 min | Exercise narrow screens, accessibility, cancellation and lifecycle edges |
| 225–270 min | Run regression and role tests, fix issues, capture evidence |
| 270–300 min | Polish if safe, rerun checks, update PR and leave handoff |

## 1 · UI — leosky-404

Make the app feel like one calm, native Android conversation from first launch to the deepest settings screen. Compare [chat](docs/design/01-chat.png), [menu](docs/design/02-menu.png), [pairing](docs/design/11-pair.png) and [settings](docs/design/12-settings.png).

- [ ] Redesign the shared type scale, spacing, icons, message grouping styles, compositor insets and touch feedback. Preserve the brand mark and color identity. Give the chat header, bubbles, audio waveform, composer and sheets a coherent hierarchy on compact and tall devices. Avoid fake Android status bars.
- [ ] Harden shared sheet, dialog, row, avatar, button and player behavior. Handle focus return, keyboard resize, long labels, modal scrolling, dismissals, disabled states and errors. One tap must activate one action. Scrubbing and switching audio must work.
- [ ] Rework message actions, pin and delete confirmations, searchable results with context and a precise jump, and a schedule manager with date validation, cancellation and visible pending items. Include an empty search state. Preserve the existing model APIs.
- [ ] Deliver an editable nickname and photo, current shared media thumbnails, live theme and wallpaper preview, readable switches, storage summary, reset confirmation and clearly simulated pairing and lock. Make settings resilient to very long names and missing photos. Keep reset deliberately hard to trigger by mistake.
- [ ] Verify keyboard-open and landscape layouts. Check all light, dark and OLED combinations with the four chat accents. Repair contrast, clipped text and accidental tap overlap. Use reduced motion and keyboard navigation to check sheets.

**Acceptance:** Edit nickname and appearance, reload, find and jump to a message, schedule and cancel a draft, then reset. Test at least one complete round trip using Back. Include three new tests covering appearance persistence, search/action navigation and scheduling or safe reset.

**Stretch:** Improve the standalone Android launch experience with manifest checks, install guidance only when relevant, and an accessible wallpaper contrast preview.

## 2 · Messaging — pricklyDev

Deliver the most dependable part of Duet. Start at [chat](docs/design/01-chat.png) and [recording](docs/design/06-record.png). Make sending, replying and recovering feel immediate.

- [ ] Rework thread rendering, date grouping, timestamps, bubble grouping, multiline input, jump-to-latest and scroll anchoring. Avoid jumps when older media loads or when returning from a viewer. Preserve the reading position on incoming replies and show a count while away from the bottom.
- [ ] Refine swipe-to-reply, hold for actions, quote navigation, cancel, edit, deleted quote fallback, pin navigation and reactions. Distinguish vertical scroll from swipe. A long press must never also send, schedule or open the media below it. Support tap and keyboard alternatives.
- [ ] Build a deterministic local delivery pipeline. Persist drafts and queued items, respect offline mode, reconcile on reload and reconnect, advance receipts in order, and deliver each due scheduled item exactly once. Cancel stale reply timers on reset. Model typing and recording states accurately for sample responses. Make demo replies optional.
- [ ] Handle safe link cards, long URLs, unsupported content, unavailable local files and view-once transitions with understandable feedback. No automatic third-party fetches. Ensure voice, circular video, art, file, call and music messages remain actionable.
- [ ] Stress-test a large synthetic history without committing generated data. Fix unnecessary rerenders or scrolling delays. Exercise storage errors and timer cleanup. Keep edits and reactions stable while new messages arrive. Preserve current persisted data and reset all demo state cleanly.

**Acceptance:** Reply while offline, reload, reconnect twice and see exactly one message with its quote. Schedule a message, leave and return, verify one delivery. Exercise swipe, scroll, long press, emoji, editing and deleting a quoted message. Add tests for queued delivery, scheduling/reset and gestures. Include one large-history observation and the tested count.

**Stretch:** Add a local undo opportunity for an accidental action, smoother unread navigation and robust draft recovery across edit/cancel cycles.

## 3 · Media and calls — chakablast812

Make sharing delightful and efficient and make every call control testable. Use [share](docs/design/03-attach.png), [gallery](docs/design/04-gallery.png), [preview](docs/design/05-preview.png), [record](docs/design/06-record.png), [incoming](docs/design/07-ringing.png) and [call](docs/design/08-call.png).

- [ ] Redesign capture, file picker, gallery, sticker import and GIF selection with previews, clear cancellation, progress, size limits, corrupt input handling and permission-free samples. Keep accessible local WebP/PNG/GIF sticker import, microphone, audio files, video and documents working.
- [ ] Implement real on-device photo sizing for supported still images. Preserve the exact Original bytes. For High quality, keep smaller inputs when sensible and aim for 500 KB–1 MB on typical large photos with bounded resizing and encoding. Never upscale or enlarge a file to hit the target. Preview actual before/after sizes. Preserve alpha and animation, avoid double compression, handle rotation and unsupported formats. Disclose lossy processing. Label simulated video optimizations honestly.
- [ ] Finish voice and circular video capture with start, pause, resume, elapsed time, playback review, discard and send. Stop tracks on every exit, including permission resolving after dismissal. Ensure preview URLs are released and duplicate sends are prevented.
- [ ] Refine captioning, view once, viewer zoom, swiping, thumbnails, shared media filters and empty states. Exclude once-only payloads from reusable galleries. Keep file downloads and video playback operational. Test files after reload.
- [ ] Redesign simulated incoming, outgoing, voice and video calls. Cover answer, decline, mute, camera, speaker routes, elapsed time, switching cameras, minimizing, restoring and ending with exactly one history entry. Mirror only the local front preview when enabled. Keep the partner view unmirrored. Demonstrate adaptive, high and data-saving modes without promising measured call quality.

**Acceptance:** Send an original and a processed photo, compare actual size and verify original byte equality. Exercise denied permission, canceled recording and sample playback. Confirm a minimized call returns with elapsed time and control states intact. Add tests covering media processing, recording cleanup or fallback, and call lifecycle. Document codecs and browser limitations.

**Stretch:** Add non-destructive photo cropping, rotate and reset, plus a measured estimate for large video sharing with a safe original-file fallback.

## 4 · Shared experiences — weerakoonchetheka-dot

Turn [Us](docs/design/09-us.png) and [Listen together](docs/design/10-listen.png) into a cohesive, useful space for two. Every tile should lead to a complete interaction and a clear way back.

- [ ] Redesign Us around current moods, small affection actions and useful previews of the latest note, next plan, drawing and local player. Distinguish my mood from the simulated partner's. Support set, change and clear with persistent state and graceful empty views.
- [ ] Deliver distinct Thinking of you, Hug and Kiss interactions with deliberate send, short motion, optional haptics, reduced-motion alternatives, cancellation, double-tap protection and one corresponding chat message. Avoid sound or vibration when disabled.
- [ ] Build a polished notes flow with compose, read, edit own note, delete confirmation or undo, multiline content, long text and empty states. Improve the bucket list with add, edit, complete, reopen, filter, remaining count and recoverable removal. Preserve stable IDs and prevent whitespace-only entries.
- [ ] Finish the drawing experience with touch and stylus input, accurate scaling, color and width, undo/redo, clear confirmation, persisted strokes and a PNG sent to chat. Handle a quick send immediately after a swipe, prevent duplicate exports, expose saving/errors and verify the resulting image decodes after reload.
- [ ] Build a complete local listening session with artwork, track selection, play, pause, seek, previous/next, elapsed and remaining time, replay, unavailable media state, share to chat and reopen the correct track. Release playback on exit. Label simulated joint listening.

**Acceptance:** Change mood, send a hug once, edit a note, complete and reopen a plan, reload, draw and share, then play a track from chat. Verify reset clears user additions. Add tests covering persistence and undo, affection with reduced motion, drawing export and track sharing.

**Stretch:** Add a local note search and an editable plan-to-note shortcut. Polish canvas responsiveness on rotation. Keep these interactions optional and uncluttered.

## Definition of done for every PR

1. All required items and acceptance scenarios in your role work against the unchanged baseline API. No inactive primary controls. Keep mock limitations visible. Check at 320×640, 360×760 and 390×844, plus keyboard-open or landscape. Capture the main journey in light and at least one dark mode. Test Android-style Back, repeated taps, cancellation, reload and offline simulation where applicable.
2. Add independent Playwright cases under your own test directory. Use fresh contexts, accessible locators, bundled media and test fixtures. Use observable outcomes instead of arbitrary sleeps. Do not mask failures by weakening shared assertions. Keep tests isolated from real contacts, hardware and external services.
3. From your own checkout run `npm run build`, `npm test -- tests/<slug>` and `npm test`. Install Playwright Chromium if needed or set DUET_CHROME to a working Chromium binary. Use a clean test server on 127.0.0.1 port 3000. The config reuses an existing server, so verify it serves your latest dist. Keep simultaneous sessions in separate environments or use a temporary untracked local Playwright configuration with a distinct port and matching baseURL. Never stop another agent's server.
4. Check `git diff --check origin/development...HEAD`, `git diff --name-only origin/development...HEAD` and `git status --short`. Confirm the diff stays inside the assigned paths. Push the final commit normally and verify the remote head equals local HEAD.
5. Put a brief handoff in `docs/handoff/<slug>/README.md` with an acceptance checklist, exact commands and results, manual walkthrough, limitations and integration notes. Include two or more screenshots with sample data, ideally one compact and one dark. No tokens, account pages, private uploads or machine paths. Exclude entire reports, builds, caches and recordings of real people.
6. Mark the PR ready for review only after verification. Its body must include the scope, completed checklist, test results, screenshots or links, remaining risks and any cross-role follow-ups. Return role, branch, final SHA, PR URL, tests and limitations to the person who launched you. Keep the PR open. A proposed plan, local-only patch or untested visual mock is insufficient.
7. If blocked, exhaust safe alternatives within your files and finish independent work. Report the exact failure, evidence, remaining work and next step. Preserve local commits if GitHub access fails. Do not claim completion, acquire broader permissions or wait indefinitely for another person.

## Morning integration — reserved for the owner and lead

Wait for the owner to confirm all four first goals are finished. Before merging, inspect the four remote heads and file boundaries. Combine them locally on a disposable integration branch based on development. Test UI → messaging → media and calls → experiences together. Review any global style clashes, stale timers, stacked overlays, media cleanup and double sends. Run the full suite and the scenario below. Send regressions back to the owning branch. Review the final revisions, resolve threads and merge approved PRs into development one at a time through GitHub. Repeat checks on the merged branch.

**Five-minute demo:** Open fresh chat → swipe to quote → send offline → reconnect → share a captioned photo → listen to audio → start and minimize a video call → open Us and return → end the call → send a drawing → open the gallery → switch to OLED → reload → reset. Verify no lingering recording, duplicate messages or missing UI. Test real Android permissions separately with sample files.

Keep main stable until the combined prototype passes. Open a reviewed development → main PR for release. Only a repository administrator merges through a PR. The author cannot approve their own PR, so arrange a separate eligible reviewer for an owner-authored release. Deploy the approved version separately. The existing hosted demo does not automatically follow GitHub pushes.

## One launch prompt for all four agents

```text
/goal Complete Duet Goal 1 for your assigned role in https://github.com/gaganaweerakoon/duet. Fetch origin and read the full plan with git show origin/development:PLAN.md before editing. Identify your authenticated GitHub username and use its exact row in the assignment table. If using a shared account, use only the uniquely preassigned agent branch in your own checkout. If ambiguous, ask before editing. Switch to that existing branch and own only its listed paths.

Deliver the entire required scope and acceptance scenarios as a working Android-first React, shadcn/ui and Tailwind prototype using local mock data. Budget about 4–5 hours for implementation, testing, fixes and polish. Work independently through the milestones. Keep going past planning and the first working screen. Preserve the shared APIs, follow the design references, test the build and full suite, fix regressions and document evidence. Take stretch work only after the core passes.

Push checkpoints only to your branch. Open one PR targeting development and update it through the final verified commit. Never merge, deploy, force-push, change permissions or push to main, development or another agent’s branch. Finish with the PR URL, branch, verified SHA, test results, screenshots and limitations. If genuinely blocked, finish all independent work and report the exact blocker and recovery step. Do not claim success without evidence.
```
