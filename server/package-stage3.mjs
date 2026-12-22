// Package already-built, reviewed assets. Never walk the working tree, copy
// the owner's Sites manifest, database, env files or browser profiles.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
if (git("status", "--porcelain"))
  throw Error("Use a clean, committed checkout");
const commit = git("rev-parse", "HEAD");
const version = "duet-stage3-" + commit.slice(0, 12);
if (JSON.parse(readFileSync("dist/duet-release.json")).stage !== 3)
  throw Error("Build the paired application first");
const out = resolve("artifacts.local");
mkdirSync(out, { recursive: true });
const folder = mkdtempSync(join(out, "package-"));
const dir = join(folder, version);
mkdirSync(join(dir, "server"), { recursive: true });
for (const file of ["start", "types", "local", "signaling", "rooms", "relay"]) {
  const path = "server/" + file + ".mjs";
  cpSync(path, join(dir, path));
}
for (const path of [
  "dist",
  "drizzle",
  "worker.local/drizzle",
  "worker.local/server/index.js",
]) {
  cpSync(path, join(dir, path.replace("worker.local", "worker")), {
    recursive: true,
  });
}
cpSync("docs/handoff/goal-3/pairing.md", join(dir, "HANDOFF.md"));
writeFileSync(
  join(dir, "package.json"),
  JSON.stringify(
    {
      name: "duet-stage3",
      private: true,
      type: "module",
      engines: { node: ">=24" },
      scripts: { start: "node server/start.mjs" },
    },
    null,
    2,
  ) + "\n",
);
writeFileSync(
  join(dir, "README.md"),
  `# Duet · Stage 3 test build

Source commit \`${commit}\` in gaganaweerakoon/duet.

Use Node 24 and run \`npm start\` in this directory. No package installation is required. Open http://localhost:3000 in two independent browser profiles. The default SQLite database lives under the current user's home directory. Set DUET_DB to an absolute private path to isolate a trial.

For phones on separate networks, the owner must first provide trusted HTTPS access. See HANDOFF.md for the Node reverse proxy, private Sites configuration and test steps. The worker directory contains the standalone module and additive migrations for a Worker with a D1 binding named DB. Keep the owner's hosting settings private. This archive contains no Site access grant or TURN credentials.

Use disposable test data. Compare safety codes privately. End the pairing before clearing browser data.
`,
);
const archive = join(folder, version + ".zip");
execFileSync("zip", ["-q", "-r", archive, version], { cwd: folder });
console.log(archive);
