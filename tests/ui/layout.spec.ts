import { expect, test, type Page } from "@playwright/test";

async function checkWidth(page: Page) {
  const overflow = await page
    .locator(".app,.timeline,.composer,.bar,.scroll-pane,.drawer,[role=dialog]")
    .evaluateAll((elements) =>
      elements
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className),
    );
  expect(overflow).toEqual([]);
}

async function contrast(page: Page) {
  return page.evaluate(() => {
    function luminance(rgb: string) {
      const [r, g, b] = rgb
        .match(/\d+/g)!
        .slice(0, 3)
        .map((value) => {
          const c = Number(value) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    }
    function ratio(text: string, bg: string) {
      const a = luminance(text),
        b = luminance(bg);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(selector)!);
    const scores: Record<string, number> = {};
    for (const bubble of [".preview-bubble.own", ".preview-bubble.theirs"]) {
      const bg = style(bubble).backgroundColor;
      scores[bubble] = ratio(style(bubble).color, bg);
      scores[bubble + " time"] = ratio(style(bubble + " .meta").color, bg);
    }
    const send = style(".send");
    scores.send = ratio(send.color, send.backgroundColor);
    scores.active = ratio(
      style(".theme-option[aria-pressed=true]").color,
      style(".theme-option[aria-pressed=true]").backgroundColor,
    );
    scores.status = ratio(
      style(".chatbar [aria-live]").color,
      style(".chatbar").backgroundColor,
    );
    return scores;
  });
}

for (const [theme, width, height] of [
  ["Light", 320, 640],
  ["Dark", 360, 760],
  ["OLED black", 390, 844],
] as const) {
  test(
    theme + " · all four accents keep text readable at " + width + "px",
    async ({ page }) => {
      page.setDefaultTimeout(10000);
      await page.setViewportSize({ width, height });
      await page.goto("/#chat");
      const tap = (name: string | RegExp) =>
        page
          .getByRole("button", { name, exact: typeof name === "string" })
          .tap();
      await tap("Back to chats");
      await tap("Settings");
      await tap(/Appearance/);
      await tap(theme);
      for (const color of ["Mint", "Apricot", "Ocean", "Lilac"]) {
        await tap(color);
        await expect(page.locator("html")).toHaveAttribute(
          "data-accent",
          color,
        );
        await checkWidth(page);
        for (const [sample, score] of Object.entries(await contrast(page)))
          expect(
            score,
            theme + " " + color + " " + sample,
          ).toBeGreaterThanOrEqual(4.5);
      }
      await page.goBack();
      await page.goBack();
      await tap("Open chat with Mira");
      await expect(page.getByLabel("Message", { exact: true })).toBeEnabled();
      await checkWidth(page);
    },
  );
}

test("keyboard viewport, landscape sheets, focus trap and one Escape per screen", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/#chat");
  const draft = page.getByLabel("Message", { exact: true });
  await draft.fill("first\nsecond\nthird\nfourth\nfifth\nsixth");
  await page.setViewportSize({ width: 320, height: 340 });
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  await expect(button("Send")).toBeInViewport({ ratio: 1 });
  await expect(draft).toBeInViewport({ ratio: 1 });
  await checkWidth(page);
  await button("Menu").focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveCSS("animation-name", "none");
  await expect(dialog.getByRole("heading")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button("Close")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(button(/Scheduled messages/)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button("Menu")).toBeFocused();
  await page.setViewportSize({ width: 760, height: 360 });
  await button("Menu").tap();
  await button(/Scheduled messages/).tap();
  await checkWidth(page);
  await expect(button("Close")).toBeInViewport();
  await page.getByLabel("Date and time").focus();
  await expect(page.getByLabel("Date and time")).toBeInViewport();
  await page.goBack();
  await expect(draft).toHaveValue(/sixth/);
  await button("Back to chats").tap();
  await button("Settings").tap();
  await button("Reset prototype").tap();
  await checkWidth(page);
  await expect(button("Cancel")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button("Reset prototype")).toBeFocused();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});
