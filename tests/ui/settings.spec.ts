import { expect, test, type Page } from "@playwright/test";
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const tap = (page: Page, name: string | RegExp) => button(page, name).tap();

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(10000);
  await page.goto("/#chat");
});

test("nickname, photo and live appearance persist through Back and reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await tap(page, "Open profile and shared media");
  const field = page.getByLabel("Nickname");
  await field.fill("   ");
  await expect(button(page, "Save")).toBeDisabled();
  const name = "Mira" + "🌊".repeat(28);
  await field.fill("  " + name);
  await tap(page, "Save");
  await expect(page.getByRole("heading", { name })).toBeVisible();
  const picker = page.locator(".page input[type=file]");
  await picker.setInputFiles({
    name: "broken.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("broken"),
  });
  await expect(page.getByRole("alert")).toContainText("Can’t read");
  await picker.setInputFiles("public/images/dog.jpg");
  await expect(button(page, "Restore sample photo")).toBeVisible();
  await tap(page, "Settings");
  await tap(page, /Appearance/);
  await tap(page, "OLED black");
  await tap(page, "Ocean");
  await tap(page, /Choose wallpaper/);
  await tap(page, /forest/i);
  await expect(
    page.getByRole("group", { name: "Live chat preview" }),
  ).toHaveCSS("background-image", /forest.jpg/);
  await page.goBack();
  await expect(button(page, "Ocean")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, /Choose wallpaper/)).toBeFocused();
  await page.goBack();
  await expect(button(page, /Appearance/)).toBeFocused();
  await page.goBack();
  await expect(field).toHaveValue(name);
  await page.goBack();
  await expect(button(page, "Open profile and shared media")).toBeFocused();
  await page.reload();
  await expect(page.locator(".chatbar")).toContainText(name);
  await expect(page.locator(".chatbar img")).toHaveAttribute("src", /^blob:/);
  await expect(page.locator("html")).toHaveAttribute("data-oled", "true");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "Ocean");
  await expect(page.locator(".thread")).toHaveCSS(
    "background-image",
    /forest.jpg/,
  );
  await expect(page.locator(".chatbar")).toBeInViewport({ ratio: 1 });
});

test("pairing and app lock stay simulated, reset defaults to cancel and clears saved changes", async ({
  page,
}) => {
  await page
    .getByLabel("Message", { exact: true })
    .fill("Keep until confirmed");
  await tap(page, "Back to chats");
  await tap(page, "Settings");
  await tap(page, /Verify devices/);
  await expect(page.getByText(/Simulation only/)).toBeVisible();
  await tap(page, "Pair again");
  await expect(page.getByText(/8124/)).toBeVisible();
  await tap(page, "The codes match");
  const toggle = page.getByRole("switch", { name: "App lock" });
  // Press the label area, away from the thumb. Feedback must not move its hit box.
  await page
    .locator(".row")
    .filter({ has: toggle })
    .tap({ position: { x: 58, y: 24 } });
  await tap(page, "Cancel");
  await expect(toggle).not.toBeChecked();
  await toggle.tap();
  await tap(page, "Simulate unlock");
  await expect(toggle).toBeChecked();
  await tap(page, /Storage/);
  await expect(page.getByText("Local files")).toBeVisible();
  await tap(page, "Clear data and reset");
  await expect(button(page, "Cancel")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Storage" })).toBeVisible();
  await page.goBack();
  await tap(page, "Reset prototype");
  await page.goBack();
  await expect(toggle).toBeChecked();
  await tap(page, "Reset prototype");
  await tap(page, "Reset prototype");
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("");
  await page.reload();
  await tap(page, "Back to chats");
  await tap(page, "Settings");
  await expect(toggle).not.toBeChecked();
});

test("profile reflects new shared photos and excludes view-once media", async ({
  page,
}) => {
  const title = "Latest beach buddy";
  await tap(page, "Attach");
  await tap(page, "Gallery");
  await tap(page, "dog");
  await page.getByPlaceholder("Add a caption").fill(title);
  await tap(page, "Send attachment");
  await tap(page, "Camera");
  await tap(page, "Use sample photo");
  await tap(page, "View once");
  await tap(page, "Send attachment");
  await tap(page, "Open profile and shared media");
  const tiles = page.locator(".page button[aria-label^='View ']");
  await expect(tiles).toHaveCount(4);
  await expect(tiles.first()).toHaveAccessibleName("View " + title);
  await tap(page, "View " + title);
  await expect(page.locator(".media-page > div > img")).toHaveAttribute(
    "alt",
    title,
  );
  await page.goBack();
  await expect(button(page, "View " + title)).toBeFocused();
});

test("the fallback initial tracks a changed nickname when the photo is missing", async ({
  page,
}) => {
  await page.route("**/images/face3.jpg", (route) => route.abort());
  await page.reload();
  const avatar = page.locator('.chatbar [data-slot="avatar-fallback"]');
  await expect(avatar).toHaveText("M");
  await tap(page, "Open profile and shared media");
  await page.getByLabel("Nickname").fill("Ari");
  await tap(page, "Save");
  await page.goBack();
  await expect(avatar).toHaveText("A");
  await expect(page.locator(".chatbar")).toContainText("Ari");
});
