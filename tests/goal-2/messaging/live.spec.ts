import { expect } from "@playwright/test";
import {
  action,
  button,
  bubble,
  click,
  field,
  log,
  observe,
  pair,
  send,
  test,
  tools,
} from "./peers";

test("simultaneous posts converge, reply, independent emoji, edit, search, pin and delete", async ({
  peers: [a, b],
}) => {
  await pair(a, b);
  await Promise.all([send(a, "Sea breeze"), send(b, "Hill walk")]);
  for (const p of [a, b]) {
    await expect(log(p).locator(".body-text")).toHaveCount(2);
    await expect(log(p).getByText(/Delivered/)).toBeVisible();
  }
  expect(await log(a).locator(".body-text").allTextContents()).toEqual(
    await log(b).locator(".body-text").allTextContents(),
  );
  await Promise.all([
    action(a, "Sea breeze", "React 🔥"),
    action(b, "Sea breeze", "React ❤️"),
  ]);
  for (const p of [a, b]) {
    await expect(bubble(p, "Sea breeze")).toContainText("🔥");
    await expect(bubble(p, "Sea breeze")).toContainText("❤️");
  }
  await action(b, "Sea breeze", "Reply");
  await send(b, "After lunch?");
  await expect(bubble(a, "After lunch?").locator(".quote")).toContainText(
    "Sea breeze",
  );
  await action(a, "Sea breeze", "Edit");
  await field(a).fill("Beach stroll");
  await click(a, "Save live edit");
  for (const p of [a, b])
    await expect(bubble(p, "After lunch?").locator(".quote")).toContainText(
      "Beach stroll",
    );
  await action(b, "Beach stroll", "Pin");
  await click(a, "Jump to pinned message");
  await tools(a, "Search live chat");
  await a.getByLabel("Find live messages").fill("hill");
  await click(a, /Partner · Hill walk/);
  await expect(bubble(a, "Hill walk")).toBeInViewport();
  await action(a, "Beach stroll", "Delete");
  await click(a, "Delete message");
  for (const p of [a, b]) {
    await expect(bubble(p, "After lunch?").locator(".quote")).toContainText(
      "Message removed",
    );
    await expect(button(p, "Jump to pinned message")).toHaveCount(0);
    await expect(log(p).getByText("Beach stroll")).toHaveCount(0);
  }
});

test("lost ACK with duplicate retries, read before ACK, foreground and viewport gating", async ({
  peers: [a, b],
}) => {
  await Promise.all([observe(a), observe(b)]);
  await pair(a, b);
  await b.evaluate(() => (window.wire.hold = ["ack", "read"]));
  await send(a, "Single copy");
  await expect(bubble(b, "Single copy")).toBeVisible();
  await expect
    .poll(() => a.evaluate(() => window.wire.sent.post))
    .toBeGreaterThanOrEqual(2);
  await expect(bubble(a, "Single copy")).toContainText("Sent");
  await expect(log(b).getByText("Single copy")).toHaveCount(1);
  await b.evaluate(() => window.wire.release(true));
  await expect(bubble(a, "Single copy")).toContainText("Read");
  await click(b, "Live message tools");
  await send(a, "Behind the dialog");
  await expect(bubble(a, "Behind the dialog")).toContainText("Delivered");
  await expect(bubble(a, "Behind the dialog")).not.toContainText("Read");
  await click(b, "Close");
  await expect(bubble(a, "Behind the dialog")).toContainText("Read");
  await send(a, "More lines\n".repeat(100));
  await log(b).evaluate((el) => (el.scrollTop = 0));
  await expect(button(b, "Latest messages ↓")).toBeVisible();
  await send(a, "Below the fold");
  await expect(bubble(a, "Below the fold")).toContainText("Delivered");
  await expect(bubble(a, "Below the fold")).not.toContainText("Read");
  await click(b, "Latest messages ↓");
  await expect(bubble(a, "Below the fold")).toContainText("Read");
  await click(b, "Leave live chat");
  await expect
    .poll(() => a.evaluate(() => window.wire.channel.readyState))
    .toBe("closed");
});

test("malformed frames, unauthorized edits, stale updates and duplicate deletes cannot overwrite history", async ({
  peers: [a, b],
}) => {
  await Promise.all([observe(a), observe(b)]);
  await pair(a, b);
  await send(a, "Owner only");
  await expect(bubble(a, "Owner only")).toContainText("Delivered");
  const id = (await bubble(a, "Owner only").getAttribute("data-row"))!;
  await b.evaluate((target) => {
    for (const frame of [
      { kind: "delete", target },
      { kind: "edit", target, text: "wrong author" },
      { kind: "post", text: " ".repeat(10) },
      { kind: "post", text: "x".repeat(4001) },
      { kind: "post", text: "wrong version", v: 2 },
      { kind: "reaction", target, emoji: "wrong" },
      { kind: "post", text: "oversized", extra: "x".repeat(26000) },
    ])
      window.wire.write(
        JSON.stringify({ v: 1, id: crypto.randomUUID(), clock: 5, ...frame }),
      );
    window.wire.write("bad json");
  }, id);
  await send(b, "Still here");
  await expect(bubble(a, "Still here")).toBeVisible();
  await expect(log(a).locator(".body-text")).toHaveText([
    "Owner only",
    "Still here",
  ]);
  await a.evaluate((target) => {
    const op = {
      v: 1,
      kind: "edit",
      target,
      id: crypto.randomUUID(),
      text: "Later",
      clock: 100,
    };
    const del = { ...op, kind: "delete", id: crypto.randomUUID(), clock: 101 };
    for (const f of [
      op,
      { ...op, id: crypto.randomUUID(), clock: 99, text: "Stale" },
      del,
      del,
      op,
      { ...op, id: crypto.randomUUID(), clock: 105 },
      { ...op, kind: "post", id: target },
    ])
      window.wire.write(JSON.stringify(f));
  }, id);
  await expect(log(b).locator(".body-text")).toHaveText([
    "Message removed",
    "Still here",
  ]);
});

test("concurrent pin choices and two pending edits converge despite reversed ACKs", async ({
  peers: [a, b],
}) => {
  await observe(b);
  await pair(a, b);
  await send(a, "Original text");
  await send(b, "Other message");
  for (const p of [a, b])
    await expect(log(p).getByText(/Delivered/)).toBeVisible();
  await Promise.all([
    action(a, "Original text", "Pin"),
    action(b, "Other message", "Pin"),
  ]);
  await expect(button(a, "Jump to pinned message")).toBeVisible();
  await expect(button(b, "Jump to pinned message")).toBeVisible();
  await expect
    .poll(
      async () =>
        (await button(a, "Jump to pinned message").textContent()) ===
        (await button(b, "Jump to pinned message").textContent()),
    )
    .toBe(true);
  await b.evaluate(() => (window.wire.hold = ["ack"]));
  for (const next of ["First edit", "Second edit"]) {
    await action(a, "Original text", "Edit");
    await field(a).fill(next);
    await click(a, "Save live edit");
    await expect(bubble(b, next)).toBeVisible();
  }
  await b.evaluate(() => window.wire.release(true));
  await expect(bubble(a, "Second edit")).toBeVisible();
  await expect(log(a).locator(".body-text")).toHaveText(
    await log(b).locator(".body-text").allTextContents(),
  );
});

test("only safe external links are actionable, with no automatic requests", async ({
  peers: [a, b],
}) => {
  const external: string[] = [];
  await pair(a, b);
  for (const p of [a, b])
    await p.route("https://**/*", (r) => {
      external.push(r.request().resourceType());
      return r.abort();
    });
  await send(
    a,
    "https://example.org/safe https://ignored@invalid.example/path javascript:alert(0) https://[bad",
  );
  await expect(log(b).getByRole("link")).toHaveCount(1);
  await expect(log(b).getByRole("link")).toHaveAttribute(
    "href",
    "https://example.org/safe",
  );
  await expect(log(b).getByRole("link")).toHaveAttribute("rel", /noreferrer/);
  await send(b, "x".repeat(4000));
  await expect(log(a).locator(".body-text").last()).toHaveText(
    "x".repeat(4000),
  );
  expect(await log(b).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
    0,
  );
  expect(external).toEqual([]);
});

test("channel-0-only peer retains two-way text, typing and delivered without extension actions", async ({
  peers: [a, b],
}) => {
  await b.evaluate(() => {
    const original = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (label, options) {
      if (options?.id === 2)
        throw new DOMException("No messaging extension", "NotSupportedError");
      return original.call(this, label, options);
    };
  });
  await pair(a, b);
  await expect(a.getByText(/Basic text and calls only/)).toBeVisible();
  for (const [from, to, msg] of [
    [a, b, "To legacy"],
    [b, a, "To extended"],
  ] as const) {
    await field(from).fill(msg);
    await expect(to.getByText("Typing…")).toBeVisible();
    await click(from, "Send live message");
    await expect(bubble(from, msg)).toContainText("Delivered");
    await expect(log(to).getByText(msg)).toHaveCount(1);
    await expect(bubble(from, msg)).not.toContainText("Read");
  }
  await field(a).fill("Checking actions");
  await click(a, "Live message tools");
  await expect(button(a, "Schedule message")).toBeDisabled();
});
