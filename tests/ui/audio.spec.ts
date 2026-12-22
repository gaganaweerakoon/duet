import { expect, test } from "@playwright/test";

test("seek without replying and switch between two voice messages", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.goto("/#chat");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Attach").tap();
  await button("Voice").tap();
  await button("Send sample audio").tap();
  await expect(button("Play audio")).toHaveCount(2);
  const seek = page.getByRole("slider", { name: "Seek audio" }).first();
  await expect(seek).toBeEnabled();
  const box = (await seek.boundingBox())!;
  await seek.tap({ position: { x: box.width * 0.55, y: box.height / 2 } });
  await expect
    .poll(async () => Number(await seek.inputValue()))
    .toBeGreaterThan(7);
  await seek.press("ArrowRight");
  await expect(page.locator(".composer-wrap .quote")).toHaveCount(0);
  await button("Play audio").first().tap();
  const players = page.locator(".wave audio");
  await expect(players.first()).toHaveJSProperty("paused", false);
  await button("Play audio").tap();
  await expect(players.first()).toHaveJSProperty("paused", true);
  await expect(players.last()).toHaveJSProperty("paused", false);
  await expect(button("Pause audio")).toHaveCount(1);
  await button("Pause audio").tap();
  await expect(players.last()).toHaveJSProperty("paused", true);
});

test("an unavailable recording cannot start playback or seek", async ({
  page,
}) => {
  await page.route("**/shore.mp3", (route) => route.abort());
  await page.goto("/#chat");
  await expect(page.locator(".wave")).toContainText("Unavailable");
  await expect(page.getByRole("button", { name: "Play audio" })).toBeDisabled();
  await expect(page.getByRole("slider", { name: "Seek audio" })).toBeDisabled();
});
