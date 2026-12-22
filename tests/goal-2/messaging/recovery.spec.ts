import { expect, type Page } from "@playwright/test";
import {
  button,
  bubble,
  click,
  enter,
  field,
  keep,
  log,
  observe,
  pair,
  send,
  test,
  tools,
} from "./peers";

async function schedule(p: Page, text: string) {
  await field(p).fill(text);
  await tools(p, "Schedule message");
  await click(p, "Schedule send");
  await expect(button(p, /Outbox \(1\)/)).toBeVisible();
}
async function request(p: Page) {
  await click(p, /Saved sends/);
  await click(p, "Review saved send");
  await click(p, "Confirm recipient and request");
}

test("an overdue scheduled post survives reload but stays private until two new decisions", async ({
  peers: [a, b],
}) => {
  await a.clock.install();
  await pair(a, b);
  await keep(a);
  await send(a, "Earlier history");
  await expect(bubble(a, "Earlier history")).toContainText("Delivered");
  await schedule(a, "Open the gate");
  await enter(a);
  await a.clock.fastForward(3_700_000);
  await click(a, /Local history/);
  await expect(
    a.getByText("Earlier history", { exact: false }).last(),
  ).toBeVisible();
  await expect(a.getByText(/Due ·/)).toBeVisible();
  await click(a, "Close");
  await enter(b);
  await observe(a);
  await pair(a, b);
  await keep(a);
  await expect(log(b).locator(".body-text")).toHaveCount(0);
  await request(a);
  await expect(button(b, "Decline saved send")).toBeVisible();
  expect(await a.evaluate(() => window.wire.sent.post || 0)).toBe(0);
  await click(b, "Decline saved send");
  await expect(a.getByText(/Partner declined/)).toBeVisible();
  await request(a);
  await click(b, "Accept saved send");
  await expect(bubble(a, "Open the gate")).toContainText("Delivered");
  await expect(log(b).locator(".body-text")).toHaveText(["Open the gate"]);
  await enter(a);
  await click(a, /Local history/);
  await expect(a.getByText(/Earlier history/)).toBeVisible();
  await expect(button(a, "Review saved send")).toHaveCount(0);
  await click(a, "Clear live data");
  await click(a, "Confirm clear");
  await expect(a.getByText("No earlier chats saved.")).toBeVisible();
  await enter(a);
  await click(a, /Local history/);
  await expect(a.getByText("No earlier chats saved.")).toBeVisible();
});

test("disconnected writes stay queued, can be canceled, and reconnect sends once", async ({
  peers: [a, b],
}) => {
  await pair(a, b);
  await a.context().setOffline(true);
  await send(a, "Discard");
  await expect(bubble(a, "Discard")).toContainText("Queued");
  await click(a, /Outbox \(1\)/);
  await click(a, "Cancel send");
  await click(a, "Close");
  await send(a, "Send after reconnect");
  await expect(bubble(a, "Send after reconnect")).toContainText("Queued");
  await a.context().setOffline(false);
  await expect(bubble(a, "Send after reconnect")).toContainText("Delivered");
  await expect(log(b).locator(".body-text")).toHaveText([
    "Send after reconnect",
  ]);
  await expect(field(a)).toHaveValue("");
});

test("failed writes back off, stop after five attempts and retain a retryable draft", async ({
  peers: [a, b],
}) => {
  await a.clock.install();
  await observe(a);
  await pair(a, b);
  await a.evaluate(() => (window.wire.dropPosts = true));
  await send(a, "Hold this draft");
  await expect(field(a)).toHaveValue("Hold this draft");
  await a.clock.runFor(24_000);
  await expect(bubble(a, "Hold this draft")).toContainText("Failed");
  expect(await a.evaluate(() => window.wire.sent.post)).toBe(5);
  await expect(log(b).locator(".body-text")).toHaveCount(0);
  await a.evaluate(() => (window.wire.dropPosts = false));
  await click(a, /Outbox \(1\)/);
  await click(a, "Retry now");
  await click(a, "Close");
  await expect(bubble(a, "Hold this draft")).toContainText("Delivered");
  await expect(log(b).locator(".body-text")).toHaveText(["Hold this draft"]);
  await expect(field(a)).toHaveValue("");
});

test("pending schedule is cancelable and active deadlines use the live connection", async ({
  peers: [a, b],
}) => {
  await a.clock.install();
  await pair(a, b);
  await schedule(a, "Canceled schedule");
  await click(a, /Outbox \(1\)/);
  await click(a, "Cancel send");
  await click(a, "Close");
  await schedule(a, "At the deadline");
  await a.clock.fastForward(3_700_000);
  await expect(bubble(a, "At the deadline")).toContainText("Delivered");
  await expect(log(b).locator(".body-text")).toHaveText(["At the deadline"]);
  await enter(a);
  await click(a, "Local history");
  await expect(a.getByText("No earlier chats saved.")).toBeVisible();
});

test("storage failures are visible without breaking direct chat", async ({
  peers: [a, b],
}) => {
  await pair(a, b);
  await a.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "local")
        throw new DOMException("Full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await tools(a, "Local history");
  await click(a, "Save this session locally");
  await expect(a.getByText(/Storage failed/)).toBeVisible();
  await click(a, "Close");
  await send(a, "Session only");
  await expect(bubble(b, "Session only")).toBeVisible();
  await enter(a);
  await click(a, "Local history");
  await expect(a.getByText("No earlier chats saved.")).toBeVisible();
});

test("a saved delivery with a lost ACK is recognized after approved resumption", async ({
  peers: [a, b],
}) => {
  await observe(b);
  await pair(a, b);
  await Promise.all([keep(a), keep(b)]);
  await b.evaluate(() => (window.wire.hold = ["ack", "read"]));
  await send(a, "Seen before disconnect");
  await expect(bubble(b, "Seen before disconnect")).toBeVisible();
  await expect(bubble(a, "Seen before disconnect")).toContainText("Sent");
  for (const p of [a, b])
    await expect(
      p.getByText("Local history enabled", { exact: true }),
    ).toBeVisible();
  await enter(a);
  await enter(b);
  await pair(a, b);
  await keep(a);
  await request(a);
  await click(b, "Accept saved send");
  await expect(bubble(a, "Seen before disconnect")).toContainText(
    "Delivered previously",
  );
  await expect(button(a, /Outbox \(/)).toHaveCount(0);
  await expect(log(b).locator(".body-text")).toHaveCount(0);
  await tools(b, "Local history");
  await expect(b.getByText(/Partner · Seen before disconnect/)).toHaveCount(1);
});

test("withdrawal invalidates a late approval from a different peer", async ({
  peers: [a, b],
  browser,
  baseURL,
}) => {
  await a.clock.install();
  await pair(a, b);
  await keep(a);
  await schedule(a, "Keep locked");
  await expect(
    a.getByText("Local history enabled", { exact: true }),
  ).toBeVisible();
  await enter(a);
  await a.clock.fastForward(3700000);
  const c = await browser.newPage({ baseURL });
  try {
    await enter(c);
    await Promise.all([observe(a), observe(c)]);
    await pair(a, c);
    await keep(a);
    await expect(log(c).locator(".body-text")).toHaveCount(0);
    await request(a);
    await c.evaluate(() => (window.wire.hold = ["allow"]));
    await click(c, "Accept saved send");
    await expect.poll(() => c.evaluate(() => window.wire.saved.length)).toBe(1);
    await click(a, /Cancel request/);
    await c.evaluate(() => window.wire.release());
    await send(c, "New conversation");
    await expect(bubble(a, "New conversation")).toBeVisible();
    expect(await a.evaluate(() => window.wire.sent.post || 0)).toBe(0);
    await expect(button(a, /Saved sends/)).toBeVisible();
    await expect(log(c).locator(".body-text")).toHaveText(["New conversation"]);
  } finally {
    await c.close();
  }
});

test("another tab clearing history cannot be undone by a stale writer", async ({
  peers: [a, b],
}) => {
  await pair(a, b);
  await keep(a);
  await send(a, "Old record");
  await expect(bubble(a, "Old record")).toContainText("Read");
  await expect(
    a.getByText("Local history enabled", { exact: true }),
  ).toBeVisible();
  const tab = await a.context().newPage();
  try {
    await enter(tab);
    await click(tab, "Local history");
    await expect(tab.getByText(/You · Old record/)).toBeVisible();
    await click(tab, "Clear live data");
    await click(tab, "Confirm clear");
    await expect(tab.getByText("No earlier chats saved.")).toBeVisible();
    await send(a, "Only in this chat");
    await expect(a.getByText(/History changed in another tab/)).toBeVisible();
    await expect(bubble(b, "Only in this chat")).toBeVisible();
    await enter(tab);
    await click(tab, "Local history");
    await expect(tab.getByText("No earlier chats saved.")).toBeVisible();
  } finally {
    await tab.close();
  }
});

test("leaving the other device closes the channel and retains an unsent draft locally", async ({
  peers: [a, b],
}) => {
  await observe(a);
  await pair(a, b);
  await field(a).fill("Copy before restarting");
  await click(b, "Leave live chat");
  await expect(a.getByText("Disconnected", { exact: true })).toBeVisible();
  await a.getByText(/Unsent draft/).click();
  await expect(a.getByLabel("Unsent draft", { exact: true })).toHaveValue(
    "Copy before restarting",
  );
  await expect
    .poll(() => a.evaluate(() => window.wire.channel.readyState))
    .toBe("closed");
  await click(a, "Local history");
  await click(a, "Clear live data");
  await click(a, "Confirm clear");
  await click(a, "Close");
  await expect(a.getByText(/Unsent draft/)).toHaveCount(0);
});

test("the offline outbox is bounded and clearing cancels it before reconnect", async ({
  peers: [a, b],
}) => {
  await observe(a);
  await pair(a, b);
  await a.context().setOffline(true);
  for (let i = 0; i < 32; i++) {
    await field(a).fill("Queued item " + i);
    await field(a).press("Enter");
  }
  await field(a).press("Enter");
  await expect(log(a).locator(".body-text")).toHaveCount(32);
  await send(a, "Keep this unsent");
  await expect(a.getByText(/Outbox full/)).toBeVisible();
  await expect(field(a)).toHaveValue("Keep this unsent");
  await tools(a, "Local history");
  await click(a, "Clear live data");
  await click(a, "Confirm clear");
  await click(a, "Close");
  await a.context().setOffline(false);
  await expect(field(a)).toHaveValue("");
  await send(a, "After clear");
  await expect(bubble(a, "After clear")).toContainText("Delivered");
  await expect(log(b).locator(".body-text")).toHaveText(["After clear"]);
  expect(await a.evaluate(() => window.wire.sent.post)).toBe(1);
});

test("damaged saved operations are isolated and can be cleared before saving again", async ({
  peers: [a, b],
}) => {
  await click(a, "Local history");
  await expect(a.getByText("No earlier chats saved.")).toBeVisible();
  await a.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("duet-live-v1");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("local", "readwrite");
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => reject(tx.error);
        tx.objectStore("local").put(
          {
            revision: crypto.randomUUID(),
            threads: [
              {
                id: crypto.randomUUID(),
                at: Date.now(),
                rows: [],
                jobs: [
                  { due: 0, op: { kind: "post", text: "invalid operation" } },
                ],
              },
            ],
          },
          "conversations",
        );
      };
    });
  });
  await enter(a);
  await expect(a.getByText(/Saved history is unreadable/)).toBeVisible();
  await click(a, "Local history");
  await click(a, "Clear live data");
  await click(a, "Confirm clear");
  await expect(a.getByText("No earlier chats saved.")).toBeVisible();
  await click(a, "Close");
  await pair(a, b);
  await keep(a);
  await send(a, "Clean start");
  await expect(bubble(a, "Clean start")).toContainText("Delivered");
  await expect(log(b).locator(".body-text")).toHaveText(["Clean start"]);
});
