import { test, expect, type Page } from "@playwright/test";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const tap = (p: Page, name: string) => btn(p, name).tap();
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
});
test("home tabs switch without stacking and the composer keeps the draft", async ({
  page: p,
}) => {
  const nav = p.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("button")).toHaveCount(4);
  await tap(p, "Calls");
  await tap(p, "Us");
  await tap(p, "Settings");
  await p.goBack();
  await expect(btn(p, "Chats")).toHaveAttribute("aria-current", "page");
  await tap(p, "Open chat with Mira");
  await expect(nav).toHaveCount(0);
  await expect(p.locator(".thread")).toHaveCSS(
    "background-image",
    /stars-flowers.svg/,
  );
  await tap(p, "Menu");
  await expect(btn(p, "Settings")).toHaveCount(0);
  await expect(btn(p, "Calls")).toHaveCount(0);
  await tap(p, "Close");
  const field = p.getByRole("textbox", { name: "Message", exact: true });
  await field.fill("An unfinished thought");
  await tap(p, "Stickers");
  await expect(btn(p, "Import sticker")).toBeVisible();
  await p.goBack();
  await expect(field).toHaveValue("An unfinished thought");
  await expect(btn(p, "Attach")).toBeVisible();
  await tap(p, "Back to chats");
  await expect(btn(p, "Open chat with Mira")).toContainText(
    "An unfinished thought",
  );
  await tap(p, "Open chat with Mira");
  await expect(field).toHaveValue("An unfinished thought");
  await p.goBack();
  await expect(nav).toBeVisible();
});
test("pattern choices tile, Plain persists and media stays reachable from Chats", async ({
  page: p,
}) => {
  await tap(p, "Shared media");
  await p.goBack();
  await tap(p, "Settings");
  await p.getByRole("button", { name: /^Wallpaper/ }).tap();
  for (const [label, url] of [
    ["Moon & hearts", "moon-hearts"],
    ["Tides", "tides"],
    ["Stars & flowers", "stars-flowers"],
  ]) {
    await tap(p, label);
    await expect(p.locator(".chat-preview")).toHaveCSS(
      "background-image",
      new RegExp(url + ".svg"),
    );
    await expect(p.locator(".thread")).toHaveCSS("background-repeat", "repeat");
    expect(
      await p.evaluate(async (file) => {
        const img = new Image();
        img.src = "/patterns/" + file + ".svg";
        await img.decode();
        return img.naturalWidth > 0;
      }, url),
    ).toBe(true);
  }
  await tap(p, "Plain");
  await tap(p, "Back");
  await tap(p, "Chats");
  await tap(p, "Open chat with Mira");
  await p.reload();
  await expect(p.locator(".thread")).toHaveCSS("background-image", "none");
  await p.goBack();
  await expect(btn(p, "Open chat with Mira")).toBeVisible();
});
test("a home search result opens the chat and Android Back returns to Chats", async ({
  page: p,
}) => {
  await tap(p, "Search chat");
  await p.getByLabel("Search messages").fill("beach");
  await p.getByRole("button", { name: /Mira .*Remember this beach/ }).tap();
  await expect(p.locator(".message.flash")).toContainText(
    "Remember this beach?",
  );
  await tap(p, "Back to chats");
  await expect(btn(p, "Open chat with Mira")).toBeVisible();
});

test("reloading with a sheet open keeps a single Back step to Chats", async ({
  page,
}) => {
  await tap(page, "Open chat with Mira");
  await tap(page, "Menu");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.reload();
  await expect(btn(page, "Back to chats")).toBeVisible();
  await tap(page, "Back to chats");
  await expect(btn(page, "Open chat with Mira")).toBeVisible();
});
