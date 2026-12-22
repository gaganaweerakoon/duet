import { fork } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
import type { Pair } from "../../../src/paired/chat/model";
export { expect };
declare global {
  interface Window {
    transport: Pair & {
      status: string;
      invite: string;
      create(name: string): Promise<void>;
      join(name: string, code: string): Promise<void>;
      unpair(): Promise<void>;
    };
  }
}
export const test = base.extend<{ other: Page }, { origin: string }>({
  origin: [
    async ({}, use) => {
      const path = resolve(
        process.env.DUET_PAIR_ROOT || ".",
        "src/paired/pair.ts",
      );
      if (!existsSync(path)) return use("");
      const child = fork("tests/goal-3/chat/serve.mjs", [], {
        env: {
          ...process.env,
          DUET_DB: ":memory:",
          DUET_ORIGIN: "",
          DUET_STUN_URLS: "",
          DUET_TURN_URLS: "",
          DUET_TURN_SECRET: "",
        },
      });
      try {
        const port = await new Promise<number>((resolve, reject) => {
          child.once("message", (p) => resolve(Number(p)));
          child.once("exit", (n) => reject(Error("Test service exited " + n)));
        });
        await use("http://127.0.0.1:" + port);
      } finally {
        if (child.connected) {
          const stopped = new Promise<void>((resolve) =>
            child.once("exit", () => resolve()),
          );
          child.disconnect();
          await stopped;
        }
      }
    },
    { scope: "worker", timeout: 100000 },
  ],
  other: async ({ browser }, use) => {
    const p = await browser.newPage({
      viewport: { width: 320, height: 720 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      await use(p);
    } finally {
      await p.close();
    }
  },
});
export const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
export const click = (p: Page, name: string) => btn(p, name).click();
export const log = (p: Page) => p.getByRole("log");
export async function pair(a: Page, b: Page, url: string, rtc = false) {
  base.skip(
    !url,
    "Set DUET_PAIR_ROOT to a Stage 3 pairing checkout or use the integrated tree.",
  );
  for (const p of [a, b]) {
    if (!rtc)
      await p.addInitScript(() =>
        Object.defineProperty(window, "RTCPeerConnection", {
          value: undefined,
        }),
      );
    p.setDefaultTimeout(15000);
  }
  await Promise.all([a.goto(url), b.goto(url)]);
  for (const p of [a, b])
    await p.waitForFunction(() => window.transport?.status === "new");
  await a.evaluate(() => window.transport.create("North"));
  await a.waitForFunction(() => !!window.transport.invite);
  const code = await a.evaluate(() => window.transport.invite);
  await b.evaluate((code) => window.transport.join("South", code), code);
  for (const p of [a, b])
    await p.waitForFunction(
      () => window.transport.status === "paired" && window.transport.connected,
    );
}
export async function send(p: Page, text: string) {
  await p.getByLabel("Message", { exact: true }).fill(text);
  await click(p, "Send");
  await expect(p.getByLabel("Message", { exact: true })).toHaveValue("");
}
export async function tools(p: Page, action: string) {
  await click(p, "Chat tools");
  await click(p, action);
}
export async function swipe(p: Page, distance = 84, dy = 0) {
  const pos = await p.locator(".dc-bubble").last().boundingBox();
  const client = await p.context().newCDPSession(p);
  const x = pos!.x + pos!.width / 2,
    y = pos!.y + pos!.height / 2;
  for (let i = 0; i <= 6; i++)
    await client.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [{ x: x + (i * distance) / 6, y: y + (i * dy) / 6 }],
    });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await client.detach();
}
