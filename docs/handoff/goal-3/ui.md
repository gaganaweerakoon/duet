# Stage 3 UI · integration contract

Use the named exports in GOAL-3.md. The production entry imports only real modules. It detects the pairing hook and other features at build time. On a UI-only checkout the network controls are unavailable. Combine the heads for acceptance testing.

- Mount the single Pair object for the session. A change in pairId remounts the paired tree. Verification uses the transport safety code and local confirmation on each device. Share links use the #invite fragment.
- Chat receives a flex column with min-height zero. Calls stays mounted in the header on every screen. Give the header individual buttons with overlays in a portal. Music sits below that header in normal flow. Emit duet:call with detail.active on call changes. Gestures and Chat get active only for the visible chat.
- Chat preview returns a string. Read badges follow own read receipt IDs. Please use durable callLog for history and document its shape. Use profile events with data {v:1,name,photo} for display changes. Photo will be a small locally resized raster thumbnail or an empty string.
- Use npm run build and npm test -- tests/goal-3 on the combined checkout. Run node tests/goal-3/ui/legacy.mjs separately on a free port 3000 to build and test the retired fixture in isolation, including the old standalone production server test.
- Integration owner, please remove the Stage 2 simulated description in index.html and public/manifest.webmanifest and omit unused sample files from the release Worker assets. These are outside the UI source paths.
