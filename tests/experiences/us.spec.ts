import { test, expect } from "@playwright/test";
import { button, openUs, tap } from "./helpers";

test("my mood is independent of the partner, survives reload and can be cleared", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await openUs(page);
  await tap(page, /My mood.*Cozy/);
  await tap(page, /Missing you/);
  await expect(button(page, /My mood.*Missing you/)).toBeVisible();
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

test("reduced motion, offline hug, cancellation and repeated send", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    navigator.vibrate = () => {
      document.body.dataset.buzz = "yes";
      return true;
    };
  });
  await page.goto("/");
  await tap(page, "Menu");
  await page.getByRole("switch", { name: "Simulate offline" }).tap();
  await tap(page, "Close");
  await openUs(page);
  await tap(page, "Kiss");
  await tap(page, "Cancel");
  await tap(page, "Thinking of you");
  await page.goBack();
  await tap(page, "Hug");
  await button(page, "Queue for Mira").evaluate((target: HTMLButtonElement) => {
    target.click();
    target.click();
  });
  await expect(
    page.getByRole("status").filter({ hasText: "Queued in this chat" }),
  ).toBeVisible();
  await expect(page.locator("[data-motion=squeeze]")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(page.locator("body")).not.toHaveAttribute("data-buzz", "yes");
  await tap(page, "View chat");
  await page.reload();
  const hug = page.locator(".message").filter({ hasText: "A hug for you 🫂" });
  await expect(hug).toHaveCount(1);
  await expect(hug.getByLabel("queued")).toHaveCount(1);
  await expect(
    page
      .locator(".message")
      .filter({ hasText: /A kiss for you|Thinking of you/ }),
  ).toHaveCount(0);
});
