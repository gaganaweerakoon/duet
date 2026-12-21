import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  timeout: 90000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3000",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    launchOptions: process.env.DUET_CHROME
      ? { executablePath: process.env.DUET_CHROME, args: ["--no-sandbox"] }
      : {},
  },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 3000 --strictPort",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: true,
  },
});
