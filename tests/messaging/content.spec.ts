import { test, expect } from "@playwright/test";
import { button, seed } from "./helpers";
import type { Msg } from "../../src/model";

test.beforeEach(async ({ page: p }) => {
  await p.goto("/#chat");
  await expect(p.locator("#message")).toBeVisible();
});

test("cards use local previews, reject credentials and wrap long URLs without fetching", async ({
  page: p,
}) => {
  const outbound: string[] = [];
  await p.route("**/*", (route) => {
    if (new URL(route.request().url()).hostname === "127.0.0.1")
      return route.continue();
    outbound.push(route.request().url());
    return route.abort();
  });
  await p.setViewportSize({ width: 320, height: 640 });
  await seed(p, { autorespond: false });
  const field = p.locator("#message");
  const url = "https://unsplash.com.example.org/" + "a".repeat(1500);
  await field.fill(url);
  await button(p, "Send").tap();
  const preview = button(p, "Preview unsplash.com.example.org");
  await preview.tap();
  const link = p.getByRole("link", { name: /unsplash.com.example.org/ });
  await expect(link).toHaveAttribute("href", url);
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link.locator("img")).toHaveCount(0);
  await field.fill("https://example.org@invalid.test/private");
  await button(p, "Send").tap();
  await expect(p.getByText("Unsafe link · Text only")).toBeVisible();
  await field.fill("https://[bad");
  await button(p, "Send").tap();
  await expect(p.getByText("Invalid link · Text only")).toBeVisible();
  await expect(p.locator(".bubble")).not.toHaveCount(0);
  expect(
    await p.locator(".timeline").evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBe(0);
  expect(outbound).toEqual([]);
});

test("missing local blobs, blocked sources, unsupported kinds and once-only media", async ({
  page: p,
}) => {
  const base = { own: true, text: "", at: Date.now(), status: "read" as const };
  await seed(p, {
    msgs: [
      { ...base, id: "noAudio", type: "audio", src: "blob-missing" },
      {
        ...base,
        id: "noImage",
        type: "photo",
        src: "https://example.org/blocked.jpg",
      },
      { ...base, id: "badPhoto", type: "photo", src: "/shore.mp3", once: true },
      { ...base, id: "unknown", type: "unknown" as Msg["type"] },
      {
        ...base,
        id: "once",
        type: "photo",
        src: "/images/bay.jpg",
        once: true,
      },
    ],
  });
  await expect(p.getByText("File unavailable on this device")).toHaveCount(2);
  await expect(p.getByText("Cannot play or display this file")).toBeVisible();
  await expect(p.getByText("Unsupported message type")).toBeVisible();
  await expect(button(p, "Play audio")).toHaveCount(0);
  await button(p, "View once").tap();
  await expect(p.getByText(/This preview closes/)).toBeVisible();
  await p.goBack();
  await expect(button(p, "Opened")).toBeDisabled();
  await p.reload();
  await expect(button(p, "Opened")).toBeDisabled();
  await expect(button(p, "View once")).toHaveCount(0);
});

test("local downloads, drawings, calls and songs keep their actions after reload", async ({
  page: p,
}) => {
  const base = { own: true, text: "", at: Date.now(), status: "read" as const };
  await seed(p, {
    msgs: [
      {
        ...base,
        id: "file",
        type: "file",
        src: "/images/bay.jpg",
        name: "beach.jpg",
      },
      { ...base, id: "drawing", type: "art", src: "/images/sea.jpg" },
      { ...base, id: "call-log", type: "call", text: "Video call · 2:10" },
      { ...base, id: "song", type: "song", text: "Sunday", src: "/sunday.mp3" },
    ],
  });
  const download = p.waitForEvent("download");
  await p.getByRole("link", { name: "beach.jpg" }).tap();
  expect((await download).suggestedFilename()).toBe("beach.jpg");
  await button(p, "Open Drawing").tap();
  await expect(button(p, "Zoom in")).toBeVisible();
  await p.keyboard.press("Escape");
  await button(p, "Sunday").tap();
  await expect(p.getByRole("heading", { name: "Sunday" })).toBeVisible();
  await p.goBack();
  await button(p, "Video call · 2:10").tap();
  await expect(button(p, "Switch camera")).toBeVisible();
  await button(p, "End call").tap();
  await expect(p.locator("#message")).toBeVisible();
});

test("recording indicator precedes a playable sample, turning replies off silences the demo", async ({
  page: p,
}) => {
  await button(p, "Voice message").press("Shift+Enter");
  await button(p, "Send sample audio").tap();
  await expect(p.getByText(/Recording…/)).toBeVisible();
  await expect(button(p, "Play audio")).toHaveCount(3);
  await button(p, "Play audio").last().tap();
  await button(p, "Pause audio").tap();
  await button(p, "Back to chats").tap();
  await button(p, "Settings").tap();
  await p.getByRole("switch", { name: "Simulated replies" }).tap();
  await p.goBack();
  await button(p, "Open chat with Mira").tap();
  await p.locator("#message").fill("Hi there");
  await button(p, "Send").tap();
  await expect(p.locator(".message").last().getByLabel("read")).toHaveCount(1);
  await p.reload();
  await expect(p.getByText(/Online · Demo/)).toBeVisible();
  await expect(p.getByText("Hi you ☀️")).toHaveCount(0);
});

test("storage failures allow a session draft and do not overwrite saved history", async ({
  page: p,
}) => {
  const field = p.locator("#message");
  await field.fill("Persisted draft");
  await p.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await field.fill("Temporary draft");
  await expect(p.getByText(/Browser storage is full/)).toBeVisible();
  await p.reload();
  await expect(field).toHaveValue("Persisted draft");
  await p.addInitScript(() => {
    if (sessionStorage.getItem("failed")) return;
    sessionStorage.setItem("failed", "true");
    IDBObjectStore.prototype.get = () => {
      throw new DOMException("Unavailable", "InvalidStateError");
    };
  });
  await p.reload();
  await expect(p.getByText(/Storage unavailable/)).toBeVisible();
  await field.fill("Session only");
  await button(p, "Send").tap();
  await expect(p.getByText("Session only")).toBeVisible();
  await p.reload();
  await expect(field).toHaveValue("Persisted draft");
});

test("a circular video loads from its stored key and opens with playback controls", async ({
  page: p,
}) => {
  // Generate a short, silent, permission-free fixture entirely in this context.
  await p.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    const stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, {
      mimeType: "video/webm;codecs=vp8",
    });
    const output = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (e) => resolve(e.data);
      recorder.onerror = reject;
    });
    recorder.start();
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? "#006849" : "#d1f2df";
      ctx.fillRect(0, 0, 128, 128);
      await new Promise(requestAnimationFrame);
    }
    recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
    const blob = await output;
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("keyval-store");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction("keyval", "readwrite");
        tx.objectStore("keyval").put(blob, "blob-circle");
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await seed(p, {
    msgs: [
      {
        id: "round",
        own: true,
        type: "round",
        src: "blob-circle",
        duration: 1,
        text: "",
        at: Date.now(),
        status: "read",
      },
    ],
  });
  const tile = button(p, "Open Video message");
  await expect(tile.locator("video")).toHaveJSProperty("videoWidth", 128);
  await tile.tap();
  await expect(p.locator(".page video[controls]")).toHaveJSProperty(
    "videoHeight",
    128,
  );
  await p.goBack();
  await expect(tile).toBeVisible();
});
