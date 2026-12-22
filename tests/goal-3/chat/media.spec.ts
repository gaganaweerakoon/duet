import { test, expect, click, btn, pair, tools, log } from "./pair";
import { devices, released } from "./devices";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
const dialog = (p: Page) => p.getByRole("dialog");
async function choose(
  p: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
) {
  await tools(p, "Attach");
  await p.getByLabel("Attachment file").setInputFiles(file);
}
async function submit(p: Page) {
  await click(p, "Send attachment");
  await expect(dialog(p)).toHaveCount(0, { timeout: 30000 });
}
async function download(p: Page, name: string) {
  const next = p.waitForEvent("download");
  await log(p)
    .getByRole("link", { name: "Download " + name, exact: true })
    .click();
  return readFile(await (await next).path());
}
test("original, High decode, malformed image and protected media gallery over relay", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  await choose(a, "public/images/bay.jpg");
  await submit(a);
  const original = await download(b, "bay.jpg");
  expect(original.equals(await readFile("public/images/bay.jpg"))).toBe(true);
  const noisy = await b.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1800;
    canvas.height = 1450;
    const c = canvas.getContext("2d")!;
    const img = c.createImageData(canvas.width, canvas.height);
    let s = 123;
    for (let i = 0; i < img.data.length; i += 4) {
      s = (s * 1664525 + 1013904223) >>> 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = s >>> 24;
      img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.98).split(",")[1];
  });
  const buffer = Buffer.from(noisy, "base64");
  await choose(b, { name: "clouds.jpg", mimeType: "image/jpeg", buffer });
  await dialog(b).getByRole("button", { name: /^High/ }).click();
  await expect(dialog(b).getByText(/Lossy JPEG/)).toBeVisible();
  await submit(b);
  const high = await download(a, "clouds.jpg");
  expect(high.length).toBeLessThanOrEqual(1000000);
  expect(high.length).toBeGreaterThan(500000);
  const width = await log(a)
    .getByAltText("clouds.jpg")
    .evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      return el.naturalWidth;
    });
  console.log(
    "Relay JPEG bytes",
    buffer.length,
    high.length,
    "decoded width",
    width,
  );
  expect(width).toBeGreaterThan(0);
  await tools(a, "Shared gallery");
  await expect(dialog(a).getByAltText("clouds.jpg")).toBeVisible();
  await click(a, "Close");
  await choose(a, {
    name: "broken.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(0),
  });
  await expect(dialog(a).getByText(/readable, nonempty/)).toBeVisible();
  await expect(btn(a, "Send attachment")).toHaveCount(0);
});
test("download consent, decline, canceled fetch, retry and safe document bytes", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  let fetches = 0;
  b.on("request", (r) => {
    if (r.url().endsWith("/api/v3/get")) fetches++;
  });
  const buffer = Buffer.alloc(1200000, 97);
  await choose(a, { name: "page.html", mimeType: "text/html", buffer });
  await submit(a);
  await expect(btn(b, "Accept file")).toBeVisible({ timeout: 15000 });
  await expect(log(b)).toContainText("page.html.download");
  expect(fetches).toBe(0);
  await click(b, "Decline");
  await expect(log(a)).toContainText("Partner declined", { timeout: 14000 });
  expect(fetches).toBe(0);
  let unblock!: () => void;
  const wait = new Promise<void>((resolve) => (unblock = resolve));
  await b.route(
    "**/api/v3/get",
    async (route) => {
      await wait;
      await route.continue().catch(() => {});
    },
    { times: 1 },
  );
  await click(b, "Accept file");
  await expect.poll(() => fetches).toBe(1);
  await click(b, "Cancel download");
  unblock();
  await expect(log(b).getByRole("link")).toHaveCount(0);
  await click(b, "Accept file");
  const file = await download(b, "page.html.download");
  expect(file.equals(buffer)).toBe(true);
  await expect(
    log(b).locator("embed,iframe,object,video,audio,img"),
  ).toHaveCount(0);
  await expect(log(a)).toContainText("Partner accepted", { timeout: 15000 });
});
test("cancel protected upload without an event, recover after denial, play recorded voice and circular video", async ({
  page: a,
  other: b,
  origin,
}) => {
  test.setTimeout(120000);
  await devices(a);
  await pair(a, b, origin);
  let unblock!: () => void;
  const wait = new Promise<void>((resolve) => (unblock = resolve));
  await a.route(
    "**/api/v3/put",
    async (route) => {
      await wait;
      await route.continue().catch(() => {});
    },
    { times: 1 },
  );
  await choose(a, "public/images/bay.jpg");
  const request = a.waitForRequest("**/api/v3/put");
  await click(a, "Send attachment");
  await request;
  await click(a, "Cancel");
  unblock();
  await click(a, "Discard");
  await a.evaluate(() => {
    window.deny = true;
  });
  await click(a, "Record voice");
  await expect(dialog(a).getByText(/Recording unavailable/)).toBeVisible();
  await click(a, "Discard");
  await a.evaluate(() => {
    window.deny = false;
    window.delay = true;
  });
  await click(a, "Circular video");
  await expect.poll(() => a.evaluate(() => !!window.grant)).toBe(true);
  await click(a, "Discard");
  await a.evaluate(() => {
    window.grant!();
    window.delay = false;
  });
  await released(a);
  for (const kind of ["voice", "video"]) {
    if (kind === "video") await tools(a, "Attach");
    await click(a, kind === "voice" ? "Record voice" : "Circular video");
    await expect(dialog(a).getByText(/Recording · [1-9]/)).toBeVisible();
    await click(a, "Stop recording");
    await released(a);
    await submit(a);
    const player = log(b).locator(kind === "voice" ? "audio" : "video");
    await player.evaluate((el: HTMLMediaElement) => el.play());
    await expect
      .poll(() => player.evaluate((el: HTMLMediaElement) => el.currentTime))
      .toBeGreaterThan(0.1);
  }
  await expect(log(b).locator("article")).toHaveCount(2);
  const url = await log(b).locator("audio").getAttribute("src");
  await click(b, "Hide chat");
  await expect
    .poll(() =>
      b.evaluate(
        (u) =>
          fetch(u!).then(
            () => true,
            () => false,
          ),
        url,
      ),
    )
    .toBe(false);
});
test("Android chooser visibility round-trip preserves input and backgrounding releases recording", async ({
  page: a,
  other: b,
  origin,
}) => {
  await devices(a);
  await pair(a, b, origin);
  const hide = (hidden: boolean) =>
    a.evaluate((value) => {
      Object.defineProperty(document, "hidden", { configurable: true, value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await tools(a, "Attach");
  const picker = a.waitForEvent("filechooser");
  await click(a, "Camera");
  const chooser = await picker;
  await hide(true);
  await expect(dialog(a)).toBeVisible();
  await hide(false);
  await chooser.setFiles("public/images/bay.jpg");
  await expect(dialog(a).getByRole("img")).toBeVisible();
  await expect(dialog(a).getByRole("link")).toHaveCount(0);
  await click(a, "Discard");
  await click(a, "Record voice");
  await expect(dialog(a).getByText(/Recording · [1-9]/)).toBeVisible();
  await hide(true);
  await released(a);
  await hide(false);
  await expect(
    dialog(a).getByRole("button", { name: "Send attachment" }),
  ).toBeVisible();
  await expect(log(b).locator("article")).toHaveCount(0);
});
