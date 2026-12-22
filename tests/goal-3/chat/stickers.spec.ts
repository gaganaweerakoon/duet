import { test, expect, click, btn, log, swipe, pair } from "./pair";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";

// Two generated solid-color frames, no external or personal assets.
const motion =
  "UklGRsAAAABXRUJQVlA4WAoAAAACAAAADwAADwAAQU5JTQYAAAD/////AABBTk1GSAAAAAAAAAAAAA8AAA8AAGQAAAJWUDggMAAAANABAJ0BKhAAEAACADQloAJ0ugH4AAOwAP7wxAv/ILlhdcjX/yA/5Af8gP/48gAAAEFOTUZEAAAAAAAAAAAADwAADwAAZAAAAFZQOCAsAAAAlAEAnQEqEAAQAAAANCWgAnS6AAOYAP75k2//kB//kB//kB//ID/iF3sgMAA=";
const dialog = (p: Page) => p.getByRole("dialog");
async function snap(p: Page, label: string) {
  expect(
    await p.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll<HTMLElement>("dialog[open],.dc-chat"),
      ].every((e) => e.scrollWidth <= e.clientWidth + 1),
    ),
  ).toBe(true);
  if (process.env.DUET_EVIDENCE)
    await p.screenshot({
      path: process.env.DUET_EVIDENCE + "/" + label + ".png",
    });
}
test("crop and export a new WebP, tap once, receive inline and swipe a sticker quote across reload", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  await click(a, "Stickers");
  await a.getByLabel("Sticker source").setInputFiles("public/images/bay.jpg");
  await click(a, "Rotate clockwise");
  await a.getByLabel("Crop zoom").fill("1.5");
  await a.getByLabel("Horizontal").fill("0.3");
  await a.getByLabel("Sticker text").fill("Sea you!");
  const link = a.getByRole("link", { name: "Export WebP" });
  await expect(link).toBeVisible();
  const download = a.waitForEvent("download");
  await link.click();
  const original = await readFile(await (await download).path());
  expect(original.toString("ascii", 8, 12)).toBe("WEBP");
  await snap(a, "editor");
  await click(a, "Save sticker");
  const sticker = "Send sticker Custom sticker.webp";
  await expect(btn(a, sticker)).toBeVisible();
  await click(a, "Favorite sticker");
  await click(a, "Favorites");
  await expect(btn(a, sticker)).toHaveCount(1);
  await snap(a, "tray");
  await btn(a, sticker).tap();
  const received = log(b).getByAltText("Sticker");
  await expect(received).toBeVisible({ timeout: 18000 });
  const raw = await received.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    return {
      size: el.naturalWidth,
      data: Array.from(
        new Uint8Array(await (await fetch(el.src)).arrayBuffer()),
      ),
    };
  });
  expect(raw.size).toBe(512);
  expect(Buffer.from(raw.data).equals(original)).toBe(true);
  await swipe(b);
  await expect(b.getByText(/Replying to .*Sticker/)).toBeVisible();
  await snap(b, "reply");
  // The first release after an Android swipe need not generate a click.
  // Cancel the browser's synthetic click while retaining the real touch.
  await b.getByLabel("Message", { exact: true }).fill("See you there");
  const submit = btn(b, "Send");
  await submit.evaluate((el) =>
    el.addEventListener("touchend", (event) => event.preventDefault(), {
      once: true,
      passive: false,
    }),
  );
  await submit.tap();
  await expect(log(b).getByText("See you there")).toHaveCount(1, {
    timeout: 10000,
  });
  await expect(log(a).getByText("See you there")).toBeVisible({
    timeout: 15000,
  });
  await expect(log(a).getByRole("button", { name: "Sticker" })).toHaveCount(1);
  await a.reload();
  await expect(log(a).getByAltText("Sticker")).toHaveCount(1, {
    timeout: 15000,
  });
  await expect(log(a).getByRole("button", { name: "Sticker" })).toHaveCount(1);
  await snap(a, "quoted");
  await click(a, "Stickers");
  await click(a, "Recents");
  await expect(btn(a, sticker)).toHaveCount(1);
  await click(a, "Remove sticker");
  await expect(btn(a, sticker)).toHaveCount(0);
  await a.goBack();
  await expect(dialog(a)).toHaveCount(0);
  await expect(log(a).getByAltText("Sticker")).toBeVisible();
});
test("multi-file fallback deduplicates, skips broken or large files and preserves animated WebP bytes", async ({
  page: a,
  other: b,
  origin,
}) => {
  await b.addInitScript(() =>
    Object.defineProperty(window, "showDirectoryPicker", { value: undefined }),
  );
  await pair(a, b, origin);
  await click(b, "Stickers");
  await expect(b.getByText(/Folder sync isn’t/)).toBeVisible();
  const buffer = Buffer.from(motion, "base64");
  const f = { name: "motion.webp", mimeType: "image/webp", buffer };
  await b
    .getByLabel("Sticker files")
    .setInputFiles([
      f,
      { ...f, name: "copy.webp" },
      { ...f, buffer: Buffer.from("invalid") },
      { ...f, buffer: Buffer.alloc(2097153) },
    ]);
  await expect(
    dialog(b).getByText(/1 added · 1 already saved · 2 unreadable/),
  ).toBeVisible({ timeout: 12000 });
  await click(b, "Send sticker motion.webp");
  const img = log(a).getByAltText("Sticker");
  await expect(img).toBeVisible({ timeout: 15000 });
  const data = await img.evaluate(async (el: HTMLImageElement) =>
    Array.from(new Uint8Array(await (await fetch(el.src)).arrayBuffer())),
  );
  expect(Buffer.from(data).equals(buffer)).toBe(true);
});
test("opt-in folder handle persists, rescans on launch and resume, handles denial and stops", async ({
  page: a,
  other: b,
  origin,
}) => {
  // Exercise a real structured-cloneable OPFS directory in place of a native picker.
  await a.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", {
      value: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(
          "Selected",
          { create: true },
        ),
    });
  });
  await pair(a, b, origin);
  async function add(name: string, color: string) {
    await a.evaluate(
      async ({ name, color }) => {
        const dir = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("Selected", { create: true });
        const file = await dir.getFileHandle(name + ".webp", { create: true });
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 64, 64);
        const blob = await new Promise<Blob>((res) =>
          canvas.toBlob((b) => res(b!), "image/webp"),
        );
        const writable = await file.createWritable();
        await writable.write(blob);
        await writable.close();
      },
      { name, color },
    );
  }
  await add("one", "green");
  await click(a, "Stickers");
  await expect(btn(a, "Send sticker one.webp")).toHaveCount(0);
  await click(a, "Choose folder and enable sync");
  await expect(btn(a, "Send sticker one.webp")).toBeVisible();
  await click(a, "Refresh folder");
  await expect(a.getByText(/Folder checked · 0 added/)).toBeVisible();
  await a.keyboard.press("Escape");
  await add("two", "blue");
  await click(a, "Stickers");
  await expect(btn(a, "Send sticker two.webp")).toBeVisible();
  await a.reload();
  await click(a, "Stickers");
  await expect(btn(a, "Send sticker two.webp")).toBeVisible();
  await add("three", "red");
  await a.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(btn(a, "Send sticker three.webp")).toBeVisible();
  await expect(dialog(a).locator(".dc-tile")).toHaveCount(3);
  await a.evaluate(() => {
    Object.assign(FileSystemDirectoryHandle.prototype, {
      queryPermission: async () => "denied",
      requestPermission: async () => "denied",
    });
  });
  await click(a, "Refresh folder");
  await expect(a.getByText(/Folder access lost/)).toBeVisible();
  await click(a, "Stop folder sync");
  await expect(a.getByText(/Folder sync off/)).toBeVisible();
  await add("four", "yellow");
  await a.reload();
  await click(a, "Stickers");
  await expect(dialog(a).locator(".dc-tile")).toHaveCount(0);
  await expect(btn(a, "Refresh folder")).toHaveCount(0);
});
