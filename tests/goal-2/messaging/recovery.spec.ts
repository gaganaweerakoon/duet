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
