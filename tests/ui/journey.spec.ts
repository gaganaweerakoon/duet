import { test, expect } from "@playwright/test";

test.use({ timezoneId: "UTC", locale: "en-GB", reducedMotion: "reduce" });

test("edit, change appearance, reload, find, schedule, cancel and reset", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(new Date("2026-06-14T09:41:00Z"));
  const tap = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" }).tap();
  // Opt in to refreshing the handoff images. Ordinary runs leave Git clean.
  async function capture(file: string) {
    if (process.env.DUET_CAPTURE_UI !== "1") return;
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode()));
    });
    await page.screenshot({
      path: "docs/handoff/ui/" + file + ".png",
      animations: "disabled",
    });
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/#chat");
  await expect(page.locator(".chatbar img")).toBeVisible();
  await expect(page.getByText("Today")).toBeInViewport();
  await capture("chat-compact");
  await page.setViewportSize({ width: 360, height: 760 });
  await page.getByText("The one with the tiny café?").tap();
  await expect(page.getByRole("button", { name: "React ❤️" })).toBeVisible();
  await capture("actions");
  await page.goBack();
  await tap("Open profile and shared media");
  await page.getByLabel("Nickname").fill("Mimi");
  await tap("Save");
  await expect(page.getByRole("heading", { name: "Mimi" })).toBeVisible();
  await tap("Settings");
  await tap(/Appearance/);
  await tap("Dark");
  await tap("Ocean");
  await tap(/Choose wallpaper/);
  await tap(/sea/i);
  await expect(page.locator(".appearance [role=status]")).toContainText(
    /sea · \d+\.\d:1 minimum text contrast/,
  );
  await capture("wallpaper-dark");
  await page.goBack();
  await expect(
    page.getByRole("group", { name: "Live chat preview" }),
  ).toHaveCSS("background-image", /sea.jpg/);
  await capture("appearance-dark");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await capture("settings-dark");
  await tap(/Verify devices/);
  await expect(page.getByText("Sample safety code")).toBeVisible();
  await capture("pairing-dark");
  await page.goBack();
  await page.goBack();
  await page.goBack();
  await expect(page.locator(".chatbar")).toContainText("Mimi");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator(".chatbar")).toContainText("Mimi");
  await expect(page.locator(".chatbar img")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator("html")).toHaveAttribute("data-accent", "Ocean");
  await expect(page.locator(".thread")).toHaveCSS(
    "background-image",
    /sea.jpg/,
  );
  await capture("chat-dark");
  await tap("Menu");
  await tap("Search chat");
  await page.getByLabel("Search messages").fill("beach");
  await expect(page.getByRole("status")).toHaveText("1 result");
  await tap(/Mimi .*Remember this beach/);
  await expect(page.locator(".message.flash")).toContainText(
    "Remember this beach?",
  );
  const draft = page.getByLabel("Message", { exact: true });
  await draft.fill("Meet at the pier at sunset?");
  await tap("Menu");
  await tap(/Scheduled messages/);
  await tap("Schedule message");
  await expect(draft).toHaveValue("");
  await tap("Menu");
  await tap(/Scheduled messages/);
  await expect(page.getByText("Meet at the pier at sunset?")).toBeVisible();
  await capture("pending-dark");
  await tap("Cancel message");
  await expect(page.getByText("No messages scheduled.")).toBeVisible();
  await page.goBack();
  await tap("Back to chats");
  await tap("Settings");
  await tap("Reset prototype");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await tap("Reset prototype");
  await expect(page.locator(".chatbar")).toContainText("Mira");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "Mint");
  await expect(page.locator(".thread")).toHaveCSS(
    "background-image",
    /stars-flowers.svg/,
  );
  await page.reload();
  await expect(page.locator(".chatbar")).toContainText("Mira");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});
