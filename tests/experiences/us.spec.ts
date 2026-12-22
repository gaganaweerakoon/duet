import { test, expect } from "@playwright/test";
import { button, openUs, saved, tap } from "./helpers";

test("my mood is independent of the partner, survives reload and can be cleared", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await openUs(page);
  await tap(page, /My mood.*Cozy/);
  await tap(page, /Missing you/);
  await expect(button(page, /My mood.*Missing you/)).toBeVisible();
  await expect
    .poll(async () => (await saved(page))?.mood)
    .toContain("Missing you");
  await page.reload();
  await openUs(page);
  await expect(page.getByText("Feeling sunny")).toBeVisible();
  await tap(page, /My mood.*Missing you/);
  await tap(page, "Clear mood");
  await tap(page, "Set my mood");
  await expect(button(page, "Clear mood")).toBeDisabled();
  await tap(page, /Sleepy/);
  await tap(page, /My mood.*Sleepy/);
  await page.keyboard.press("Escape");
  await expect(button(page, /My mood.*Sleepy/)).toBeVisible();
  await page.goBack();
  await expect(button(page, "Us")).toBeVisible();
});

test("slash gestures play without creating messages", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.vibrate = () => {
      document.body.dataset.buzz = "yes";
      return true;
    };
  });
  await page.goto("/#chat");
  await expect(page.locator(".message").first()).toBeVisible();
  const count = await page.locator(".message").count();
  const field = page.locator("#message");
  await field.fill("/");
  await tap(page, /kiss/);
  await tap(page, "Send");
  await expect(page.locator(".gesture.kiss span")).toHaveCount(42);
  await expect(page.locator("body")).toHaveAttribute("data-buzz", "yes");
  await expect(page.locator(".gesture")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await field.fill("/hug");
  await tap(page, "Send");
  await expect(page.locator(".gesture.hug")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(page.locator(".message")).toHaveCount(count);
  await page.reload();
  await expect(page.locator(".message")).toHaveCount(count);
  await expect(page.locator(".gesture")).toHaveCount(0);
});
