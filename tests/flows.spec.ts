import { test, expect, type Page, type Locator } from "@playwright/test";
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" }).first();
const tap = (page: Page, name: string | RegExp) => button(page, name).tap();
const back = async (page: Page) => {
  await page.goBack();
};
const last = (page: Page) => page.locator(".message").last();

async function touch(page: Page, locator: Locator, action: "hold" | "swipe") {
  const box = (await locator.boundingBox())!;
  const client = await page.context().newCDPSession(page);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point],
  });
  if (action === "swipe") {
    for (const delta of [12, 26, 48, 67])
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ ...point, x: point.x + delta }],
      });
  } else await page.waitForTimeout(650);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await client.detach();
}
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(12000);
  await page.goto("/#chat");
  await expect(page.locator("#message")).toBeVisible();
});

test("send, simulated response, edit, pin, search, reload and delete", async ({
  page: p,
}) => {
  const field = p.locator("#message");
  await field.fill("Hello there");
  await tap(p, "Send");
  await expect(p.getByText("Hi you ☀️")).toBeVisible({ timeout: 8000 });
  await p.getByText("Hello there").tap();
  await tap(p, "Edit");
  await expect(field).toHaveValue("Hello there");
  await field.fill("Hello from Duet");
  await tap(p, "Save edit");
  await p.getByText("Hello from Duet").tap();
  await tap(p, "Pin");
  await expect(button(p, "Unpin")).toBeVisible();
  await p.reload();
  await tap(p, "Unpin");
  await tap(p, "Menu");
  await tap(p, "Search chat");
  await p.getByLabel("Search messages").fill("from Duet");
  await tap(p, /You .*Hello from Duet/);
  await p.getByText("Hello from Duet").tap();
  await tap(p, "Delete");
  await tap(p, "Delete for both");
  await expect(p.getByText("Hello from Duet")).toHaveCount(0);
});

test("swipe reply, long press reactions, schedule and record sample", async ({
  page: p,
}) => {
  const first = p.getByText("Remember this beach?", { exact: true }).first();
  await touch(p, first, "swipe");
  await expect(p.getByText("Reply to Mira")).toBeVisible();
  await p.locator("#message").fill("Absolutely");
  await tap(p, "Send");
  await expect(last(p).locator(".quote")).toContainText("Remember this beach?");
  await touch(p, p.getByText("Absolutely"), "hold");
  await tap(p, "React 🔥");
  await expect(p.locator(".reaction").filter({ hasText: "🔥" })).toBeVisible();
  await p.locator("#message").fill("Later today");
  await touch(p, button(p, "Send"), "hold");
  await tap(p, "Schedule message");
  await tap(p, "Menu");
  await tap(p, /Scheduled messages/);
  await expect(p.getByText("Later today")).toBeVisible();
  await tap(p, "Cancel message");
  await tap(p, "Close");
  await touch(p, button(p, "Voice message"), "hold");
  await tap(p, "Send sample audio");
  await expect(p.getByRole("button", { name: "Play audio" })).toHaveCount(2);
});

test("sample gallery, captions, photo viewer and one-time preview", async ({
  page: p,
}) => {
  await tap(p, "Attach");
  await tap(p, "Gallery");
  await tap(p, "dog");
  await tap(p, /Original/);
  await p.getByPlaceholder("Add a caption").fill("Beach buddy");
  await tap(p, "Send attachment");
  await tap(p, "Open Beach buddy");
  await tap(p, "Zoom in");
  await tap(p, "Back");
  await tap(p, "Menu");
  await tap(p, "Shared media");
  await expect(p.locator('.page img[alt="Beach buddy"]')).toBeVisible();
  await back(p);
  await tap(p, "Camera");
  await tap(p, "Use sample photo");
  await tap(p, "View once");
  await tap(p, "Send attachment");
  await tap(p, "View once");
  await expect(p.getByText(/This preview closes/)).toBeVisible();
  await back(p);
  await expect(button(p, "Opened")).toBeDisabled();
});

test("video and incoming call controls plus Android back", async ({
  page: p,
}) => {
  await tap(p, "Video call");
  await tap(p, "Mute");
  await expect(button(p, "Unmute")).toBeVisible();
  await expect(button(p, "Switch camera preview")).toBeVisible();
  await tap(p, "Switch camera");
  await expect(p.getByText("Rear")).toBeVisible();
  await tap(p, "Call settings");
  await tap(p, "High");
  await tap(p, "Done");
  await expect(p.getByText(/Simulated call.*High/)).toBeVisible();
  await tap(p, "Minimize call");
  await expect(p.locator("#message")).toBeEnabled();
  await tap(p, "End call");
  await expect(last(p)).toContainText("Video call");
  await tap(p, "Back to chats");
  await tap(p, "Calls");
  await tap(p, "Try an incoming call");
  await tap(p, "Answer");
  await tap(p, "End call");
  await tap(p, "Back to chats");
  await tap(p, "Us");
  await back(p);
  await tap(p, "Open chat with Mira");
  await expect(button(p, "Video call")).toBeVisible();
});

test("notes, bucket list, drawing and playback", async ({ page: p }) => {
  await tap(p, "Back to chats");
  await tap(p, "Us");
  await tap(p, /Love notes/);
  await p.getByPlaceholder(/Leave Mira/).fill("Dinner at seven");
  await tap(p, "Leave note");
  await expect(p.getByText("Dinner at seven")).toBeVisible();
  await tap(p, "Back");
  await tap(p, /Bucket list/);
  await p.getByPlaceholder("Something to try together").fill("Surf lesson");
  await tap(p, "Add to list");
  const item = p.getByRole("checkbox", { name: "Surf lesson" });
  await item.tap();
  await expect(item).toBeChecked();
  await back(p);
  await tap(p, /Listen together/);
  await tap(p, "Play");
  await tap(p, "Pause");
  await tap(p, "Next track");
  await back(p);
  await tap(p, /Draw together/);
  await touch(p, p.getByLabel("Drawing canvas"), "swipe");
  // Let Chromium end the synthetic swipe before starting a new tap.
  await p.waitForTimeout(650);
  await tap(p, "Send drawing");
  await expect(button(p, "Open Drawing")).toBeVisible({ timeout: 20000 });
  const drawing = button(p, "Open Drawing").locator("img");
  await expect(drawing).toHaveJSProperty("naturalWidth", 720, {
    timeout: 15000,
  });
});

test("small screen, simulated offline, theme and prototype reset", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 405 });
  await p.locator("#message").fill("Compressed keyboard viewport");
  await expect(button(p, "Send")).toBeInViewport();
  expect(
    await p
      .locator(".timeline")
      .evaluate((e) => e.scrollWidth === e.clientWidth),
  ).toBeTruthy();
  await tap(p, "Back to chats");
  await tap(p, "Settings");
  await p.getByRole("switch", { name: "Simulate offline" }).tap();
  await tap(p, "Chats");
  await tap(p, "Open chat with Mira");
  await tap(p, "Send");
  await expect(last(p).locator("[aria-label=queued]")).toHaveCount(1);
  await tap(p, /Tap to reconnect/);
  await expect(last(p).locator("[aria-label=read]")).toHaveCount(1);
  await tap(p, "Back to chats");
  await tap(p, "Settings");
  await tap(p, /Appearance/);
  await tap(p, "OLED black");
  await expect(p.locator("html")).toHaveAttribute("data-oled", "true");
  await tap(p, "Back");
  await tap(p, "Reset prototype");
  await tap(p, "Reset prototype");
  await expect(p.locator("html")).toHaveAttribute("data-oled", "false");
  await expect(p.getByText("Compressed keyboard viewport")).toHaveCount(0);
});
