import { test, expect, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { button, start, tap } from "./devices";

test.skip(
  !existsSync("src/paired/chat/call.ts") || !existsSync("src/paired/pair.ts"),
  "Requires the real calling and pairing modules.",
);
test.use({
  launchOptions: {
    executablePath: process.env.DUET_CHROME,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
test.setTimeout(130000);

async function receiving(page: Page) {
  await expect
    .poll(
      () =>
        page.getByLabel("Partner stream").evaluate((v: HTMLVideoElement) => {
          const stream = v.srcObject as MediaStream | null;
          return (
            v.videoWidth > 0 &&
            stream
              ?.getAudioTracks()
              .some((t) => t.readyState === "live" && !t.muted)
          );
        }),
      { timeout: 24000 },
    )
    .toBe(true);
}

test("real WebRTC with Chromium media sources survives switching tabs and opening sheets", async ({
  browser,
  baseURL,
}) => {
  const { a, b } = await start(browser, baseURL, true);
  try {
    await expect(button(a, "Start video call")).toHaveCount(0);
    await tap(b, "Settings");
    await tap(b, "End pairing");
    await expect(button(b, "Keep pairing")).toBeFocused();
    await tap(a, "Calls");
    await expect(a.getByText("No calls yet")).toBeVisible();
    await tap(a, "Start video call");
    await expect(button(b, "Answer")).toBeVisible({ timeout: 20000 });
    await tap(b, "Answer");
    await Promise.all([receiving(a), receiving(b)]);
    await tap(a, "Minimize call");
    await tap(a, "Chats");
    await tap(a, "Chat with Robin");
    await expect(button(a, "Return to call")).toBeVisible();
    await tap(a, "Stickers");
    await expect(a.getByRole("dialog", { name: "Stickers" })).toBeVisible();
    await a.goBack();
    await expect(button(a, "Stickers")).toBeVisible();
    await a.goBack();
    await tap(a, "Settings");
    await tap(a, "End pairing");
    await expect(button(a, "Keep pairing")).toBeFocused();
    await expect(button(a, "End pairing for both")).toBeInViewport();
    await tap(a, "Keep pairing");
    await tap(a, "Return to call");
    await Promise.all([receiving(a), receiving(b)]);
    await tap(b, "End call");
    await expect(a.getByRole("dialog", { name: "Call" })).toHaveCount(0, {
      timeout: 18000,
    });
    for (const [page, expected] of [
      [a, /Outgoing · \d+:/],
      [b, /Incoming · \d+:/],
    ] as const) {
      await tap(page, "Calls");
      await expect(page.getByText(expected)).toBeVisible({ timeout: 16000 });
      await expect(page.getByText("Video call", { exact: true })).toHaveCount(
        1,
      );
    }
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
