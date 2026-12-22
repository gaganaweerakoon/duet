import { expect, test, type Page } from "@playwright/test";
import {
  back,
  button,
  connect,
  enter,
  open,
  pair,
  repeat,
  sheet,
  synced,
  tap,
} from "./helpers";

async function restart(p: Page) {
  await p.reload();
  await tap(p, "Menu");
  await tap(p, "Live chat");
}
const key = "duet-live-us-snapshot-v1";
test("device-only save, unrelated session isolation and explicit two-person restore with reversed pairing roles", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  const c = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await pair(a, b);
    await tap(a, /My mood/);
    await tap(a, /Happy/);
    await tap(b, /My mood/);
    await tap(b, /Sleepy/);
    await tap(a, "Hug");
    await tap(a, "Send Hug");
    await tap(a, /Love notes/);
    await a.getByLabel("New note").fill("Watercolour on Sunday");
    await tap(a, "Add note");
    await synced(a);
    const stale = await a.evaluate(() =>
      window.usFrames.findLast((v) => JSON.parse(v).action?.kind === "add")!,
    );
    await back(a);
    await tap(b, /Bucket list/);
    await b.getByLabel("New plan").fill("Find an easel");
    await tap(b, "Add plan");
    await b.getByRole("checkbox").tap();
    await synced(b);
    await back(b);
    await tap(b, /Draw together/);
    await b.getByLabel("Shared canvas", { exact: true }).tap();
    await synced(b);
    await tap(a, "Saved snapshot");
    expect(
      await a.evaluate((key) => localStorage.getItem(key), key),
    ).toBeNull();
    await tap(a, "Save on this device");
    await expect(
      sheet(a).getByText("Snapshot saved on this device."),
    ).toBeVisible();
    expect(
      await b.evaluate((key) => localStorage.getItem(key), key),
    ).toBeNull();
    await restart(a);
    await enter(c);
    await connect(a, c);
    await open(a);
    await open(c);
    await expect(sheet(c).getByText("No mood yet")).toBeVisible();
    expect(
      await a.evaluate(() =>
        window.usFrames.every((f) =>
          ["welcome", "hello"].includes(JSON.parse(f).kind),
        ),
      ),
    ).toBe(true);
    await tap(c, /Love notes/);
    await a.evaluate((old) => window.activity.send(old), stale);
    await tap(a, /Love notes/);
    await a.getByLabel("New note").fill("Only this chat");
    await tap(a, "Add note");
    await synced(a);
    await expect(c.getByRole("article")).toHaveCount(1);
    await expect(c.getByRole("article")).toHaveText("Only this chat");
    await Promise.all([restart(a), restart(b)]);
    await connect(b, a);
    for (const p of [a, b]) await open(p);
    await b.getByRole("switch", { name: "Vibrate for affection" }).tap();
    await tap(a, "Saved snapshot");
    await tap(a, "Offer saved snapshot");
    await tap(b, "Decline restore");
    await expect(a.getByText(/Restore declined/)).toBeVisible();
    expect(
      await a.evaluate(() =>
        window.usFrames.every(
          (f) => !f.includes("Watercolour") && !f.includes("easel"),
        ),
      ),
    ).toBe(true);
    await tap(a, "Offer saved snapshot");
    await tap(b, "Accept restore");
    await expect(sheet(b).getByText("Shared snapshot restored.")).toBeVisible();
    await synced(a);
    await repeat(a, "restore");
    await tap(a, "Clear local snapshot");
    expect(
      await a.evaluate((key) => localStorage.getItem(key), key),
    ).toBeNull();
    await back(a);
    await expect(
      sheet(a).getByRole("heading", { name: /Sleepy/ }),
    ).toBeVisible();
    await expect(
      sheet(b).getByRole("heading", { name: /Happy/ }),
    ).toBeVisible();
    for (const p of [a, b]) {
      await tap(p, /Love notes/);
      await expect(p.getByRole("article")).toHaveCount(1);
      await expect(p.getByRole("article")).toContainText(
        "Watercolour on Sunday",
      );
      await back(p);
      await tap(p, /Bucket list/);
      await expect(
        p.getByRole("checkbox", { name: "Find an easel" }),
      ).toBeChecked();
      await back(p);
      await tap(p, /Draw together/);
      await expect(
        p.getByLabel("Shared canvas", { exact: true }).locator("path"),
      ).toHaveCount(1);
    }
    await expect(button(b, "Undo my stroke")).toBeEnabled();
    await expect(button(a, "Undo my stroke")).toBeDisabled();
    expect(await b.evaluate(() => window.buzzes)).toBe(0);
  } finally {
    await b.close();
    await c.close();
  }
});

test("invalid frames and unavailable local storage fail without breaking the session", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await pair(a, b);
    await tap(a, "Kiss");
    await tap(a, "Send Kiss");
    await synced(a);
    await tap(a, "Saved snapshot");
    await a.evaluate((key) => localStorage.setItem(key, "invalid"), key);
    await tap(a, "Offer saved snapshot");
    await expect(sheet(a).getByText(/Cannot read/)).toBeVisible();
    await a.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new Error("full");
      };
      const send = RTCDataChannel.prototype.send.bind(window.activity);
      const base = {
        ...JSON.parse(
          window.usFrames.find((f) => JSON.parse(f).kind === "op")!,
        ),
        kind: "op",
        seq: 2,
        time: 2,
      };
      send("{");
      send("!".repeat(50000));
      for (const action of [
        {
          kind: "stroke",
          board: "",
          ink: { color: 1, width: 1, points: [-1, 1100] },
        },
        {
          kind: "music",
          value: { track: "unknown", seconds: 0, playing: true },
        },
        { kind: "mood", value: 1 },
        { kind: "add", list: "notes", text: " ".repeat(1050) },
        {
          kind: "restore",
          key: crypto.randomUUID(),
          data: {
            v: 1,
            mine: "",
            theirs: "",
            notes: [],
            plans: [],
            drawing: [],
          },
        },
      ])
        send(JSON.stringify({ ...base, action }));
    });
    await tap(a, "Save on this device");
    await expect(sheet(a).getByText(/Could not save/)).toBeVisible();
    await back(a);
    await tap(a, "Hug");
    await tap(a, "Send Hug");
    await expect(sheet(b).getByText("Partner · Hug")).toBeVisible();
    await expect(sheet(b).getByText("No mood yet")).toBeVisible();
    await expect(button(b, /Draw together/)).toContainText("0 strokes");
  } finally {
    await b.close();
  }
});

test("canceling the offer and clearing a copy revoke consent", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await pair(a, b);
    await tap(a, "Saved snapshot");
    await tap(a, "Save on this device");
    await tap(a, "Offer saved snapshot");
    await expect(button(b, "Accept restore")).toBeVisible();
    await tap(a, "Cancel restore");
    await expect(button(b, "Accept restore")).toHaveCount(0);
    await tap(a, "Offer saved snapshot");
    await expect(button(b, "Accept restore")).toBeVisible();
    await tap(a, "Clear local snapshot");
    await expect(button(b, "Accept restore")).toHaveCount(0);
    await tap(a, "Offer saved snapshot");
    await expect(
      a.getByText("No saved snapshot on this device."),
    ).toBeVisible();
    expect(
      await a.evaluate(() =>
        window.usFrames.some((f) => JSON.parse(f).action?.kind === "restore"),
      ),
    ).toBe(false);
  } finally {
    await b.close();
  }
});
