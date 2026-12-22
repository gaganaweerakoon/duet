// The combined checkout has two disjoint test entries. Only the isolated
// legacy build can access the old fixtures. Keep Playwright CLI filters intact.
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
const args = process.argv.slice(2);
function run(cmd, argv) {
  const result = spawnSync(cmd, argv, {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (
  !args.length &&
  existsSync("tests/goal-3/ui/legacy.mjs") &&
  existsSync("src/paired/Shell.tsx")
) {
  run(process.execPath, ["tests/goal-3/ui/legacy.mjs"]);
  run("npm", ["run", "test:paired"]);
} else run("playwright", ["test", ...args]);
