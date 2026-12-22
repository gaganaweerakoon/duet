import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { button, start, tap } from "./helpers";

test.beforeEach(async ({ page }) => start(page));
async function picker(
  page: Page,
  name: string,
  file: string | { name: string; buffer: Buffer; mimeType: string },
) {
  const event = page.waitForEvent("filechooser");
  await tap(page, name);
  await (await event).setFiles(file);
}
async function gallery(page: Page) {
  await tap(page, "Menu");
  await tap(page, "Shared media");
}

test("document and audio file retain downloads, captions and playback offline after reload", async ({
  page,
}) => {
  await tap(page, "Back to chats");
  await tap(page, "Settings");
  await page.getByRole("switch", { name: "Simulate offline" }).tap();
  await tap(page, "Chats");
  await tap(page, "Open chat with Mira");
  const buffer = Buffer.from("Trip to the beach");
  await tap(page, "Attach");
  await picker(page, "File", {
    name: "weekend.txt",
    buffer,
    mimeType: "text/plain",
  });
  await page.getByLabel("Caption").fill("Our plan");
  await tap(page, "Send attachment");
  await expect(page.locator(".message").last()).toContainText("Our plan");
  await tap(page, "Attach");
  await picker(page, "Audio", "public/shore.mp3");
  await expect(page.getByText(/0:18/).last()).toBeVisible();
  await page.getByLabel("Caption").fill("Waves");
  await tap(page, "Send attachment");
  await expect(
    page.locator(".message").last().locator("audio"),
  ).toHaveAttribute("src", /^blob:/);
  // Chat stays mounted under the preview. A blob URL alone doesn't mean
  // the history traversal back to chat has finished.
  await expect(button(page, "Attach")).toBeVisible();
  await page.waitForFunction(() => history.state?.level === 1);
  await page.reload();
  await expect(page.locator(".message [aria-label=queued]")).toHaveCount(2);
  await button(page, "Play audio").last().tap();
  await expect(button(page, "Pause audio")).toHaveCount(1);
  await tap(page, "Pause audio");
  await gallery(page);
  await page.getByRole("tab", { name: "Audio" }).tap();
  await expect(button(page, /shore.mp3/)).toBeVisible();
  await page.getByRole("tab", { name: "Files" }).tap();
  const event = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download weekend.txt" }).tap();
  expect((await readFile(await (await event).path())).equals(buffer)).toBe(
    true,
  );
});

test("sticker import persists, GIF preview cancels and invalid stickers are rejected", async ({
  page,
}) => {
  await tap(page, "Attach");
  await tap(page, "Stickers");
  await picker(page, "Import sticker", "public/images/bay.jpg");
  await expect(page.getByRole("alert")).toContainText("WebP, PNG or GIF");
  await tap(page, "Cancel");
  await picker(page, "Import sticker", "public/brand/duet-icon-512.png");
  await tap(page, "Add to stickers");
  await expect(
    button(page, "Imported sticker 1").locator("img"),
  ).toHaveAttribute("src", /^blob:/);
  await page.reload();
  await tap(page, "Attach");
  await tap(page, "Stickers");
  await tap(page, "Imported sticker 1");
  await tap(page, "Send attachment");
  await expect(button(page, "Open Sticker")).toHaveCount(1);
  await tap(page, "Attach");
  await tap(page, "GIFs");
  await page.getByLabel("Search gifs").fill("nothing");
  await expect(page.getByText(/No matches/)).toBeVisible();
  await page.getByLabel("Search gifs").fill("heart");
  await tap(page, "heart");
  await expect(page.getByAltText("Preview")).toHaveAttribute(
    "src",
    "/gifs/heart.gif",
  );
  await page.goBack();
  await tap(page, "Close");
  await tap(page, "Close");
  await expect(button(page, "Open Sticker")).toHaveCount(1);
});

test("once-only video never appears in filters or thumbnails and reusable video plays after reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await tap(page, "Camera");
  await tap(page, "Use sample video");
  await expect(page.getByText(/Simulated quality/)).toBeVisible();
  await tap(page, "View once");
  await tap(page, "Send attachment");
  await gallery(page);
  const videos = page.getByRole("tab", { name: "Videos" });
  await videos.tap();
  await expect(page.getByText("No videos yet")).toBeVisible();
  await tap(page, "Back");
  await tap(page, "View once");
  await expect(page.getByRole("link", { name: "Download" })).toHaveCount(0);
  await expect(page.locator(".mc-viewer video[controls]")).toHaveJSProperty(
    "paused",
    false,
  );
  await page.goBack();
  await expect(button(page, "Opened")).toBeDisabled();
  await tap(page, "Attach");
  await tap(page, "Gallery");
  await picker(page, "Choose from device", "src/media-calls/shore.webm");
  await page.getByLabel("Caption").fill("Rolling waves");
  await tap(page, "Send attachment");
  await expect(
    button(page, "Open Rolling waves").locator("video"),
  ).toHaveAttribute("src", /^blob:/);
  await page.reload();
  await gallery(page);
  await videos.tap();
  await tap(page, "Rolling waves");
  await expect(page.locator(".mc-viewer video[controls]")).toHaveJSProperty(
    "paused",
    false,
  );
  await expect(page.locator(".mc-viewer footer video")).toHaveCount(1);
  await tap(page, "Back");
  await expect(videos).toHaveAttribute("aria-selected", "true");
});

test("compact gallery supports thumbnail navigation, swipe, zoom and jump", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await gallery(page);
  const tabs = page.getByRole("tablist");
  expect(await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await tap(page, "Last summer");
  await expect(page.getByText("12 of 12")).toBeVisible();
  const stage = page.locator(".mc-viewer img").first();
  const rect = (await stage.boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const y = rect.y + rect.height / 2;
  async function swipe() {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 55, y }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: 200, y }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }
  await swipe();
  await expect(page.getByText("11 of 12")).toBeVisible();
  await button(page, "Zoom in").press("Enter");
  await expect(button(page, "Zoom out")).toBeVisible();
  await swipe();
  await expect(page.getByText("11 of 12")).toBeVisible();
  await session.detach();
  await button(page, "Show Last summer, 12").press("Enter");
  await expect(button(page, "Zoom in")).toBeVisible();
  await tap(page, "Go to message");
  await expect(button(page, "Open Last summer")).toBeInViewport();
});

test("preview URLs are revoked on cancellation and storage failures can be retried", async ({
  page,
}) => {
  await tap(page, "Attach");
  await tap(page, "Gallery");
  await picker(page, "Choose from device", "public/images/dog.jpg");
  const url = await page.getByAltText("Preview").getAttribute("src");
  expect(url).toMatch(/^blob:/);
  await tap(page, "Cancel");
  await expect(page.getByRole("dialog", { name: "Gallery" })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        (src) =>
          fetch(src!).then(
            () => true,
            () => false,
          ),
        url,
      ),
    )
    .toBe(false);
  await picker(page, "Choose from device", "public/images/dog.jpg");
  await page.getByLabel("Caption").fill("Retry");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (value instanceof Blob) {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("Full", "QuotaExceededError");
      }
      return put.call(this, value, key);
    };
  });
  await tap(page, "Send attachment");
  await expect(page.getByRole("alert")).toContainText("storage");
  await expect(page.getByLabel("Caption")).toHaveValue("Retry");
  await tap(page, "Send attachment");
  await expect(button(page, "Open Retry")).toHaveCount(1);
});
