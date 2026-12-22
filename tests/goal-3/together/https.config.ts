import { defineConfig } from "@playwright/test";
if (!process.env.G3_TLS || !process.env.G3_SPKI)
  throw Error("Run node tests/goal-3/together/https.mjs");
export default defineConfig({
  testDir: ".",
  testMatch: "paired.spec.ts",
  outputDir: "../../../test-results/together-https",
  workers: 1,
  use: {
    baseURL: process.env.G3_TLS,
    launchOptions: {
      args: ["--ignore-certificate-errors-spki-list=" + process.env.G3_SPKI],
    },
  },
});
