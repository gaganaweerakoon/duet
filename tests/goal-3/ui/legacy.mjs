// Run the existing tests in a private, disposable copy. In particular, the
// Stage 2 production-server test reads dist directly. Never replace the release
// bundle or expose a demo switch in the real application.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve, join } from "node:path";
import { createServer } from "node:net";

const probe = createServer();
await new Promise((ok, fail) =>
  probe.once("error", fail).listen(3000, "127.0.0.1", () => probe.close(ok)),
);
const cache = resolve("node_modules/.cache");
await mkdir(cache, { recursive: true });
const dir = await mkdtemp(join(cache, "legacy-"));
try {
  for (const name of [
    "src",
    "tests",
    "public",
    "server",
    "drizzle",
    "index.html",
    "vite.config.ts",
    "tsconfig.json",
    "playwright.config.ts",
    "package.json",
  ]) {
    await cp(name, join(dir, name), {
      recursive: true,
      filter: (path) => path !== "tests/goal-3" && path !== "src/paired",
    });
  }
  const entry = await readFile(
    new URL("./legacy.tsx", import.meta.url),
    "utf8",
  );
  await writeFile(
    join(dir, "src/main.tsx"),
    entry.replaceAll("../../../src/", "./"),
  );
  for (const args of [
    ["run", "build"],
    ["test", "--", ...process.argv.slice(2)],
  ]) {
    const result = spawnSync("npm", args, { cwd: dir, stdio: "inherit" });
    if (result.status !== 0) {
      process.exitCode = 1;
      break;
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
