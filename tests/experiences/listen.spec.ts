import { test, expect } from "@playwright/test";
import { button, openUs, saved, tap } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await openUs(page);
});

test("change tracks, share, reload, play from chat, seek, replay and release playback", async ({
  page,
}) => {
  await tap(page, /Listen together/);
  const audio = page
    .getByRole("region", { name: "Listen together" })
    .locator("audio");
  await tap(page, "Play");
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0);
  await tap(page, "Next track");
  await expect(page.getByRole("heading", { name: "Sunday" })).toBeVisible();
  await expect(audio).toHaveJSProperty("paused", false);
  await tap(page, "Pause");
  await tap(page, "Previous track");
  await expect(button(page, "Saltwater")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await tap(page, "Sunday");
  await expect(audio).toHaveAttribute("src", "/sunday.mp3");
  await expect(button(page, "Share track")).toBeEnabled();
  await button(page, "Share track").evaluate((target: HTMLButtonElement) => {
    target.click();
    target.click();
  });
  await expect(
    page.locator(".message").getByRole("button", { name: "Sunday" }),
  ).toHaveCount(1);
  await expect
    .poll(async () => (await saved(page))?.msgs.at(-1)?.text)
    .toBe("Sunday");
  await page.reload();
  await tap(page, "Sunday");
  await expect(page.getByRole("heading", { name: "Sunday" })).toBeVisible();
  await expect(audio).toHaveAttribute("src", "/sunday.mp3");
  await tap(page, "Play");
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0);
  await tap(page, "Pause");
  const position = page.getByRole("slider", { name: "Song position" });
  await position.tap();
  await expect(page.getByLabel("Elapsed time")).toHaveText(/0:1[56]/);
  await expect(page.getByLabel("Remaining time")).toHaveText(/−0:1[67]/);
  await position.press("End");
  await tap(page, "Replay");
  await expect(button(page, "Pause")).toBeVisible();
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeLessThan(5);
  const handle = await audio.elementHandle();
  await page.goBack();
  await expect(button(page, "Back to chats")).toBeVisible();
  expect(
    await handle!.evaluate(
      (el: HTMLAudioElement) => el.paused && !el.hasAttribute("src"),
    ),
  ).toBe(true);
  await openUs(page);
  await expect(button(page, /Listen together.*Sunday/)).toBeVisible();
});

test("an unavailable sample offers retry and another working track", async ({
  page,
}) => {
  await page.route("**/saltwater.mp3", (route) => route.abort());
  await tap(page, /Listen together/);
  await expect(page.getByRole("alert")).toContainText("Audio unavailable");
  await expect(button(page, "Share track")).toBeDisabled();
  await tap(page, "Sunday");
  await tap(page, "Play");
  await expect(button(page, "Pause")).toBeVisible();
  await tap(page, "Previous track");
  await expect(button(page, "Retry playback")).toBeVisible();
  await page.unroute("**/saltwater.mp3");
  await tap(page, "Retry playback");
  await expect(button(page, "Pause")).toBeVisible();
  await expect(button(page, "Share track")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Us" })).toBeVisible();
});
