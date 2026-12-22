import { readFile } from "node:fs/promises";
import {
  test,
  expect,
  pair,
  files,
  offer,
  accept,
  button,
  click,
  clear,
  choose,
  closeFiles,
  stopped,
} from "./pair";
import type { Page } from "@playwright/test";
async function download(p: Page) {
  const next = p.waitForEvent("download");
  await p.getByRole("link", { name: "Download file" }).click();
  return readFile(await (await next).path());
}
test("accept before bytes, verify original, then decode High in the reverse direction", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(a);
  await files(b);
  const original = await readFile("public/images/bay.jpg");
  await offer(a, "public/images/bay.jpg");
  await expect(button(b, "Accept file")).toBeVisible();
  await expect(b.getByText("bay.jpg")).toBeVisible();
  await expect(b.getByText(/image\/jpeg/)).toContainText(
    original.length + " bytes",
  );
  expect(await a.evaluate(() => window.binaryFrames)).toBe(0);
  await accept(a, b);
  expect((await download(b)).equals(original)).toBe(true);
  const transport = await a.evaluate(() => [
    window.fileDC.label,
    window.fileDC.id,
    window.fileDC.ordered,
    window.largest,
    window.maxBuffered,
  ]);
  expect(transport.slice(0, 3)).toEqual(["duet-media-v1", 4, true]);
  expect(transport[3]).toBeLessThanOrEqual(12 * 1024 + 41);
  expect(transport[4]).toBeLessThanOrEqual(96 * 1024);
  await clear(a, b);
  const source = await b.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1600;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(canvas.width, canvas.height);
    let state = 42;
    for (let i = 0; i < image.data.length; i += 4) {
      state = (state * 1664525 + 1013904223) >>> 0;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = state >>> 24;
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.96).split(",")[1];
  });
  const buffer = Buffer.from(source, "base64");
  await choose(b, { name: "texture.jpg", mimeType: "image/jpeg", buffer });
  await b.getByRole("button", { name: /^High/ }).click();
  await expect(b.getByText(/Lossy JPEG/)).toBeVisible();
  await click(b, "Offer file");
  await accept(b, a);
  const result = await download(a);
  expect(result.length).toBeLessThan(buffer.length);
  expect(result.length).toBeGreaterThan(500000);
  expect(result.length).toBeLessThanOrEqual(1000000);
  const size = await a
    .getByAltText("File preview")
    .evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      return [el.naturalWidth, el.naturalHeight];
    });
  expect(size[0]).toBeGreaterThan(0);
  expect(size[0]).toBeLessThanOrEqual(2400);
  console.log(
    "Generated JPEG bytes",
    buffer.length,
    "→",
    result.length,
    "decoded",
    size,
  );
});

async function play(p: Page, tag: "audio" | "video") {
  const el = p.getByRole("dialog").locator(tag);
  await el.evaluate((e: HTMLMediaElement) => e.play());
  await expect
    .poll(() => el.evaluate((e: HTMLMediaElement) => e.currentTime))
    .toBeGreaterThan(0.1);
}
test("record with consent, stop late captures, play received voice and release preview URLs", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(a);
  await a.evaluate(() => {
    window.deny = true;
  });
  await click(a, "Record voice");
  await expect(a.getByText(/Microphone unavailable/)).toBeVisible();
  await a.evaluate(() => {
    window.deny = false;
    window.delay = true;
  });
  await click(a, "Record voice");
  await expect.poll(() => a.evaluate(() => !!window.grant)).toBe(true);
  await a.goBack();
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await a.evaluate(() => {
    window.grant!();
    window.delay = false;
  });
  await stopped(a);
  await files(a);
  await click(a, "Record voice");
  await expect(button(a, "Stop recording")).toBeVisible();
  await click(a, "Discard");
  await stopped(a);
  await click(a, "Record voice");
  await expect(a.getByText(/0:01 \/ 1:00/)).toBeVisible();
  await click(a, "Stop recording");
  await expect(a.getByText(/voice · audio/)).toBeVisible();
  await stopped(a);
  await click(a, "Offer file");
  await files(b);
  await accept(a, b);
  await play(b, "audio");
  const url = await b.getByRole("dialog").locator("audio").getAttribute("src");
  await closeFiles(b);
  await expect
    .poll(() =>
      b.evaluate(
        (url) =>
          fetch(url!).then(
            () => true,
            () => false,
          ),
        url,
      ),
    )
    .toBe(false);
  await files(b);
  await play(b, "audio");
  await clear(a, b);
});
test("concurrent clip and sticker, imported audio and download-only active document", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await Promise.all([files(a), files(b)]);
  const gif = Buffer.from(
    "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    "base64",
  );
  await Promise.all([
    offer(a, "src/media-calls/shore.webm"),
    offer(b, { name: "tiny.gif", mimeType: "image/gif", buffer: gif }, true),
  ]);
  await Promise.all([accept(a, b), accept(b, a)]);
  await play(b, "video");
  expect((await download(a)).equals(gif)).toBe(true);
  expect(
    (await download(b)).equals(await readFile("src/media-calls/shore.webm")),
  ).toBe(true);
  await clear(a, b);
  await clear(b, a);
  await offer(b, "public/shore.mp3");
  await accept(b, a);
  await play(a, "audio");
  await clear(b, a);
  const doc = Buffer.from("<html><h1>Download only</h1></html>");
  await offer(a, { name: "report.html", mimeType: "text/html", buffer: doc });
  await expect(b.getByText("report.html.download")).toBeVisible();
  await accept(a, b);
  await expect(
    b.getByRole("dialog").locator("iframe,object,embed,img,video,audio"),
  ).toHaveCount(0);
  const link = b.getByRole("link", { name: "Download file" });
  await expect(link).toHaveAttribute("download", "report.html.download");
  expect(
    await link.evaluate(async (e: HTMLAnchorElement) =>
      (await fetch(e.href)).headers.get("content-type"),
    ),
  ).toBe("application/octet-stream");
  expect((await download(b)).equals(doc)).toBe(true);
});
test("High preserves animated, small and transparent source bytes", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(a);
  await files(b);
  const png = await a.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 600;
    const c = canvas.getContext("2d")!;
    const d = c.createImageData(900, 600);
    for (let i = 0; i < d.data.length; i += 65536)
      crypto.getRandomValues(d.data.subarray(i, i + 65536));
    c.putImageData(d, 0, 0);
    return canvas.toDataURL().split(",")[1];
  });
  const alpha = Buffer.from(png, "base64");
  expect(alpha.length).toBeGreaterThan(1000000);
  // Add a valid GIF comment so preserving an animation is exercised above
  // the encoder threshold, independently of its already-small shortcut.
  const gif = await readFile("public/gifs/heart.gif");
  const block = Buffer.alloc(256, 65);
  block[0] = 255;
  const animated = Buffer.concat([
    gif.subarray(0, -1),
    Buffer.from([0x21, 0xfe]),
    ...Array(4096).fill(block),
    Buffer.from([0, 0x3b]),
  ]);
  for (const original of [
    { name: "heart.gif", mimeType: "image/gif", buffer: animated },
    { name: "glass.png", mimeType: "image/png", buffer: alpha },
    {
      name: "bay.jpg",
      mimeType: "image/jpeg",
      buffer: await readFile("public/images/bay.jpg"),
    },
  ]) {
    await choose(a, original);
    await a.getByRole("button", { name: /^High/ }).click();
    await expect(a.getByText(/original kept/i)).toBeVisible();
    await click(a, "Offer file");
    await accept(a, b);
    expect((await download(b)).equals(original.buffer)).toBe(true);
    await clear(a, b);
  }
});
