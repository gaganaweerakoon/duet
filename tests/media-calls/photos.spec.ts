import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { button, start, tap, upload } from "./helpers";

test.beforeEach(async ({ page }) => start(page));

async function download(page: Page, caption: string) {
  await tap(page, "Open " + caption);
  const event = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download" }).tap();
  const bytes = await readFile(await (await event).path());
  await tap(page, "Back");
  return bytes;
}

test("original bytes survive reload and high quality uses the measured smaller JPEG", async ({
  page,
}) => {
  const jpeg = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 2700;
    c.height = 1800;
    const g = c.getContext("2d")!;
    const pixels = g.createImageData(c.width, c.height);
    let seed = 12345;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      const v = seed >>> 24;
      pixels.data[i] = v;
      pixels.data[i + 1] = v;
      pixels.data[i + 2] = v;
      pixels.data[i + 3] = 255;
    }
    g.putImageData(pixels, 0, 0);
    return c.toDataURL("image/jpeg", 0.96).split(",")[1];
  });
  const buffer = Buffer.from(jpeg, "base64");
  expect(buffer.length).toBeGreaterThan(1_000_000);
  const file = { buffer, name: "Texture.jpg", mimeType: "image/jpeg" };
  for (const label of ["Original", "High quality"]) {
    await upload(page, file);
    await expect(button(page, /Original/)).toContainText(
      (buffer.length / 1e6).toFixed(2) + " MB",
    );
    await expect(page.getByText(/Lossy JPEG/)).toBeVisible();
    const size = await button(page, /High quality/).innerText();
    await tap(page, new RegExp(label));
    await page.getByLabel("Caption").fill(label);
    await button(page, "Send attachment").evaluate((b: HTMLButtonElement) => {
      b.click();
      b.click();
    });
    await expect(button(page, "Open " + label)).toHaveCount(1);
    await page.reload();
    const saved = await download(page, label);
    if (label === "Original") expect(saved.equals(buffer)).toBe(true);
    else {
      expect(saved.length).toBeGreaterThanOrEqual(500_000);
      expect(saved.length).toBeLessThanOrEqual(1_000_000);
      expect(size).toContain((saved.length / 1000).toFixed(1) + " KB");
      console.log(
        "Measured JPEG bytes",
        buffer.length,
        "→",
        saved.length,
        size,
      );
    }
  }
});

test("rejects empty and corrupt images without sending and keeps animated GIF bytes", async ({
  page,
}) => {
  await upload(page, {
    name: "empty.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(0),
  });
  await expect(page.getByRole("alert")).toContainText("empty");
  await page
    .getByLabel("Choose attachment")
    .setInputFiles({
      name: "bad.png",
      mimeType: "image/png",
      buffer: Buffer.from("89504e470d0a1a0a", "hex"),
    });
  await expect(page.getByRole("alert")).toContainText("decoded");
  await expect(button(page, "Send attachment")).toHaveCount(0);
  await tap(page, "Choose another");
  await page
    .getByLabel("Choose attachment")
    .setInputFiles("public/gifs/heart.gif");
  await page.getByLabel("Caption").fill("Animated");
  await tap(page, "Send attachment");
  expect(
    (await download(page, "Animated")).equals(
      await readFile("public/gifs/heart.gif"),
    ),
  ).toBe(true);
});
