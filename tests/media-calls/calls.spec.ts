import { expect, test } from "@playwright/test";
import { button, start, tap } from "./helpers";
test.beforeEach(async ({ page }) => start(page));

test("minimized video keeps controls and elapsed time through sharing and ends once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await tap(page, "Video call");
  await tap(page, "Mute");
  await tap(page, "Call settings");
  await tap(page, "Save data");
  await expect(page.getByText("Favors lower data use")).toBeVisible();
  await tap(page, "High");
  await tap(page, "Bluetooth");
  await page.getByRole("switch", { name: "Mirror self-view only" }).tap();
  await page.goBack();
  const local = page.getByAltText("Sample self-view");
  await expect(local).toHaveCSS("transform", "matrix(-1, 0, 0, 1, 0, 0)");
  await expect(page.getByAltText("Mira", { exact: true })).toHaveCSS(
    "transform",
    "none",
  );
  await tap(page, "Switch camera");
  await expect(local).toHaveCSS("transform", "none");
  await tap(page, "Turn camera off");
  await expect(page.getByText(/Simulated call.*Bluetooth/)).toBeVisible();
  await tap(page, "Turn camera on");
  const timer = page.getByText(/Simulated call.*High/);
  await expect(timer).toHaveText(/\d+:[0-5][0-9]/);
  const seconds = (text: string) => {
    const [, minutes, secs] = text.match(/(\d+):(\d+)/)!;
    return +minutes * 60 + Number(secs);
  };
  const before = seconds(await timer.innerText());
  await tap(page, "Minimize call");
  await tap(page, "Stickers");
  await page.goBack();
  await expect(button(page, "Return to call")).toBeVisible();
  await tap(page, "Camera");
  await tap(page, "Use sample photo");
  await tap(page, "Send attachment");
  await expect(button(page, "Return to call")).toBeVisible();
  await tap(page, "Return to call");
  await expect(button(page, "Unmute")).toBeVisible();
  await expect(page.getByText("Rear")).toBeVisible();
  await expect(button(page, "Audio output")).toHaveText("Bluetooth");
  await expect
    .poll(async () => seconds(await timer.innerText()))
    .toBeGreaterThan(before);
  await button(page, "End call").evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(
    page.locator(".message").filter({ hasText: /Video call ·/ }),
  ).toHaveCount(1);
  await tap(page, "Back to chats");
  await tap(page, "Calls");
  await expect(button(page, /Video call · .*Outgoing/)).toHaveCount(1);
});
test("decline and answer an incoming call, Escape closes only settings and Back writes one summary", async ({
  page,
}) => {
  await tap(page, "Back to chats");
  await tap(page, "Calls");
  await tap(page, "Try an incoming video call");
  await tap(page, "Decline");
  await expect(
    page.locator(".message").filter({ hasText: "Video call · Declined" }),
  ).toHaveCount(1);
  await tap(page, "Back to chats");
  await tap(page, "Calls");
  await tap(page, "Try an incoming call");
  await tap(page, "Answer");
  await tap(page, "Audio output");
  await tap(page, "Earpiece");
  await page.keyboard.press("Escape");
  await expect(page.getByText(/Simulated call.*Earpiece/)).toBeVisible();
  await page.setViewportSize({ width: 640, height: 320 });
  await expect(button(page, "End call")).toBeInViewport();
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "Calls", exact: true }),
  ).toBeVisible();
  await expect(button(page, /Voice call · .*Incoming/)).toHaveCount(1);
  await tap(page, "Back");
  await tap(page, "Open chat with Mira");
  await expect(button(page, "Voice call")).toBeVisible();
});
