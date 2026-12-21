import { expect, test, type Page } from "@playwright/test";
import { button, openUs, saved, tap } from "./helpers";

async function swipe(page: Page) {
  const canvas = page.getByLabel("Drawing canvas");
  await expect(canvas).toBeInViewport();
  const box = (await canvas.boundingBox())!;
  const client = await page.context().newCDPSession(page);
  for (const dx of [0.2, 0.4, 0.6, 0.8]) {
    await client.send("Input.dispatchTouchEvent", {
      type: dx === 0.2 ? "touchStart" : "touchMove",
      touchPoints: [{ x: box.x + box.width * dx, y: box.y + box.height * 0.5 }],
    });
  }
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await client.detach();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await openUs(page);
  await tap(page, /Draw together/);
});

test("share immediately after a swipe and decode the final stroke after reload", async ({
  page,
}) => {
  await tap(page, "Rose ink");
  await page.getByRole("slider", { name: "Brush width" }).press("End");
  await swipe(page);
  await tap(page, "Send drawing");
  const art = button(page, "Open Drawing");
  await expect(art).toHaveCount(1);
  await expect
    .poll(async () => (await saved(page))?.msgs.at(-1)?.type)
    .toBe("art");
  await page.reload();
  const img = art.locator("img");
  await expect(img).toHaveJSProperty("naturalWidth", 720);
  await expect(img).toHaveJSProperty("naturalHeight", 800);
  const decoded = await img.evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const blob = await (await fetch(image.src)).blob();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixel = (x: number, y: number) =>
      Array.from(context.getImageData(x, y, 1, 1).data);
    return { type: blob.type, last: pixel(570, 400), outside: pixel(570, 365) };
  });
  expect(decoded).toEqual({
    type: "image/png",
    last: [199, 56, 114, 255],
    outside: [255, 255, 255, 255],
  });
  await openUs(page);
  await expect(page.getByLabel("Drawing preview")).toBeVisible();
  await tap(page, /Draw together/);
  await expect(button(page, "Undo")).toBeEnabled();
});

test("undo and redo a pen stroke, confirm clear and rotate without losing the canvas", async ({
  page,
}) => {
  const paper = page.getByLabel("Drawing canvas");
  await paper.tap();
  await tap(page, "Undo");
  await expect(button(page, "Send drawing")).toBeDisabled();
  await tap(page, "Redo");
  await page.setViewportSize({ width: 760, height: 360 });
  await expect(button(page, "Send drawing")).toBeInViewport();
  const box = (await paper.boundingBox())!;
  const session = await page.context().newCDPSession(page);
  for (const type of ["mousePressed", "mouseMoved", "mouseReleased"] as const) {
    await session.send("Input.dispatchMouseEvent", {
      type,
      pointerType: "pen",
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      x: box.x + box.width * (type === "mousePressed" ? 0.25 : 0.75),
      y: box.y + box.height * 0.25,
    });
  }
  await session.detach();
  const lines = paper.locator("path[d]");
  await expect(lines).toHaveCount(2);
  await tap(page, "Undo");
  await expect(lines).toHaveCount(1);
  await tap(page, "Redo");
  await expect(lines).toHaveCount(2);
  await tap(page, "Clear canvas");
  await tap(page, "Cancel");
  await expect(lines).toHaveCount(2);
  await tap(page, "Clear canvas");
  await tap(page, "Clear all");
  await expect(lines).toHaveCount(0);
  await expect(button(page, "Redo")).toBeDisabled();
  await page.goBack();
  await expect(page.getByLabel("Drawing preview")).toHaveCount(0);
});

test("failed export is recoverable and a repeated send creates one image", async ({
  page,
}) => {
  await page.getByLabel("Drawing canvas").tap();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      HTMLCanvasElement.prototype.toBlob = original;
      callback(null);
    };
  });
  await tap(page, "Send drawing");
  await expect(page.getByRole("alert")).toContainText("PNG");
  await button(page, "Send drawing").evaluate((target: HTMLButtonElement) => {
    target.click();
    target.click();
  });
  await expect(button(page, "Open Drawing")).toHaveCount(1);
});

test("Back during PNG encoding cancels the send and retains the sketch", async ({
  page,
}) => {
  await page.getByLabel("Drawing canvas").tap();
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      window.addEventListener(
        "finish-export",
        () =>
          encode.call(this, (blob) => {
            callback(blob);
            document.body.dataset.encoded = "yes";
          }),
        { once: true },
      );
    };
  });
  await tap(page, "Send drawing");
  await expect(page.getByText("Saving PNG…")).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Drawing preview")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-export")));
  await expect(page.locator("body")).toHaveAttribute("data-encoded", "yes");
  await tap(page, "Back");
  await expect(button(page, "Us")).toBeVisible();
  await expect(button(page, "Open Drawing")).toHaveCount(0);
  await expect.poll(async () => (await saved(page))?.drawing.length).toBe(1);
});
