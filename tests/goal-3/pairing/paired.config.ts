// Keep the real release on its own port, apart from the legacy fixture.
import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import base from "../../../playwright.config";
const url = "http://127.0.0.1:3162";
export default defineConfig({
  ...base,
  testDir: resolve("tests/goal-3"),
  outputDir: resolve("paired-results.local"),
  use: { ...base.use, baseURL: url },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 3162 --strictPort",
    cwd: resolve("."),
    url,
    reuseExistingServer: false,
    env: {
      DUET_DB: ":memory:",
      DUET_ORIGIN: "",
      DUET_TURN_SECRET: "",
      DUET_TURN_URLS: "",
    },
  },
});
