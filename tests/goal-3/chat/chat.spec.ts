import {
  test,
  expect,
  pair,
  send,
  click,
  btn,
  log,
  tools,
  swipe,
} from "./pair";
test("real relay, visibility receipts, swipe quote, edit, pin, search and tombstones after restart", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  await click(b, "Hide chat");
  await send(a, "Sunrise");
  await expect(b.locator("output")).toHaveText("Sunrise", { timeout: 12000 });
  await expect(log(a)).toContainText("Delivered", { timeout: 12000 });
  await click(b, "Open chat");
  await expect(log(a)).toContainText("Read", { timeout: 12000 });
  await swipe(b, 31);
  await expect(btn(b, "Cancel reply")).toHaveCount(0);
  await swipe(b, 52, 95);
  await expect(btn(b, "Cancel reply")).toHaveCount(0);
  await swipe(b);
  await expect(btn(b, "Cancel reply")).toBeVisible();
  await send(b, "Tomorrow");
  await expect(log(a).getByText("Tomorrow")).toBeVisible({ timeout: 12000 });
  await btn(a, "Message actions").first().click();
  await click(a, "Edit");
  await a.getByLabel("Edit text").fill("Sunset");
  await click(a, "Save changes");
  await expect(log(b).getByText("Sunset", { exact: true })).toHaveCount(2, {
    timeout: 12000,
  });
  await b.reload();
  await expect(log(b).getByText("Sunset", { exact: true })).toHaveCount(2, {
    timeout: 12000,
  });
  await btn(b, "Message actions").first().click();
  await click(b, "React ❤️");
  await expect(log(a)).toContainText("❤️", { timeout: 12000 });
  await btn(b, "Message actions").first().click();
  await click(b, "Pin");
  await expect(a.getByText(/Pinned · Sunset/)).toBeVisible({ timeout: 12000 });
  await tools(a, "Search messages");
  await a.getByLabel("Search conversation").fill("sun");
  await a.getByRole("dialog").getByRole("button", { name: "Sunset" }).click();
  await expect(a.locator(".dc-found")).toHaveCount(1);
  await btn(a, "Message actions").first().click();
  await click(a, "Delete");
  await click(a, "Delete for both");
  await expect(log(b).getByText("Message deleted")).toHaveCount(2, {
    timeout: 12000,
  });
  await b.reload();
  await expect(log(b).getByText("Message deleted")).toHaveCount(2, {
    timeout: 12000,
  });
  await expect(log(b)).not.toContainText("Sunset");
});
test("offline, queued restart, transient typing and gestures, concurrent text and safe links", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  await a.getByLabel("Message", { exact: true }).fill("Composing");
  await expect(b.getByText("Typing…")).toBeVisible({ timeout: 9000 });
  await send(a, "/hug");
  await send(b, "/kiss");
  await expect
    .poll(
      () =>
        b.evaluate(
          () =>
            window.transport.events.filter((e) => e.kind === "gesture").length,
        ),
      { timeout: 10000 },
    )
    .toBe(2);
  await expect(log(b).locator("article")).toHaveCount(0);
  await Promise.all([
    send(a, "https://example.org/test"),
    send(b, "https://name:password@example.org"),
  ]);
  await expect(log(b).locator("a")).toHaveCount(1, { timeout: 12000 });
  await expect(log(b).locator("a")).toHaveAttribute("rel", /noreferrer/);
  await a.context().setOffline(true);
  await send(a, "Queued while offline");
  await expect(log(a).getByText("Queued", { exact: true })).toBeVisible();
  await a.context().setOffline(false);
  await a.reload();
  await expect(log(b).getByText("Queued while offline")).toHaveCount(1, {
    timeout: 18000,
  });
  await expect(log(a).getByText("Queued while offline")).toHaveCount(1, {
    timeout: 18000,
  });
});

test("explicit retry, offline recovery, protected edits, forged metadata and unpair without history leakage", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  let fail = true;
  await a.route("**/api/v3/send", (route) => {
    if (fail && route.request().postDataJSON().ttl === 0) {
      fail = false;
      return route.fulfill({ status: 507, json: { now: Date.now() } });
    }
    return route.continue();
  });
  await send(a, "Retry from queue");
  await expect(btn(a, "Retry")).toBeVisible({ timeout: 14000 });
  await expect(log(b).locator("article")).toHaveCount(0);
  await click(a, "Retry");
  await expect(log(b).getByText("Retry from queue")).toHaveCount(1, {
    timeout: 16000,
  });
  await b.evaluate(async () => {
    const pair = window.transport;
    const target = pair.events.find((e) => e.kind === "message")!.id;
    await pair.send("edit", { target, text: "Other user's edit" });
    await pair.send("delete", { target });
    await pair.send("sticker", {
      kind: "sticker",
      ref: "not a valid reference",
      mime: "image/svg+xml",
      name: "bad.svg",
      size: 3,
    });
    await pair.send("message", { text: "/hug" });
    await pair.send("message", { text: "Received once", token: "repeat" });
    await pair.send("message", { text: "Received once", token: "repeat" });
    await pair.send("message", { text: "Sentinel" });
  });
  await expect(log(a).getByText("Sentinel")).toBeVisible({ timeout: 17000 });
  for (const p of [a, b]) {
    await expect(log(p).getByText("Received once")).toHaveCount(1);
    await expect(log(p).getByText("Retry from queue")).toHaveCount(1);
    await expect(log(p).locator("article")).toHaveCount(3);
  }
  await b.evaluate(() => window.transport.unpair());
  for (const p of [a, b])
    await expect
      .poll(() => p.evaluate(() => window.transport.status), { timeout: 18000 })
      .toBe("new");
  await pair(a, b, origin);
  for (const p of [a, b])
    await expect(log(p).locator("article")).toHaveCount(0);
});
test("schedule survives reload, sends once after the due time, cancellation and revocation clear jobs", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  async function queue(text: string, delay: number) {
    await click(a, "Chat tools");
    await a.getByRole("button", { name: /^Schedule message/ }).click();
    await a.getByLabel("Scheduled message", { exact: true }).fill(text);
    const time = await a.evaluate((delay) => {
      const d = new Date(window.transport.now() + delay);
      return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 19);
    }, delay);
    await a.getByLabel("Send at").fill(time);
    await click(a, "Schedule send");
    await expect(a.getByRole("dialog")).toHaveCount(0);
  }
  await queue("Scheduled post", 7000);
  await expect(log(b).locator("article")).toHaveCount(0);
  await a.reload();
  await expect(log(b).getByText("Scheduled post")).toHaveCount(1, {
    timeout: 24000,
  });
  await queue("Cancel me", 120000);
  await click(a, "Chat tools");
  await a.getByRole("button", { name: /^Schedule message/ }).click();
  await click(a, "Cancel scheduled message");
  await queue("Remove on unpair", 180000);
  await b.evaluate(() => window.transport.unpair());
  await expect
    .poll(() => a.evaluate(() => window.transport.status), { timeout: 20000 })
    .toBe("new");
  await expect
    .poll(() =>
      a.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const req = indexedDB.open("duet-chat-queue-v3");
            req.onsuccess = () => {
              const db = req.result;
              const count = db
                .transaction("scheduled")
                .objectStore("scheduled")
                .count();
              count.onsuccess = () => {
                resolve(count.result);
                db.close();
              };
            };
            req.onerror = reject;
          }),
      ),
    )
    .toBe(0);
});

test("large offline history renders in pages and search reaches an unloaded message", async ({
  page: a,
  other: b,
  origin,
}) => {
  await pair(a, b, origin);
  await a.context().setOffline(true);
  await a.evaluate(async () => {
    await window.transport.send("message", { text: "Morning light" });
    for (let i = 1; i <= 104; i++)
      await window.transport.send("message", { text: "Journal entry " + i });
  });
  await expect(log(a).locator("article")).toHaveCount(100);
  await expect(log(a)).not.toContainText("Morning light");
  await tools(a, "Search messages");
  await a.getByLabel("Search conversation").fill("Morning light");
  await click(a, "Morning light");
  await expect(log(a).locator(".dc-found")).toBeInViewport();
  await expect(log(a).locator("article")).toHaveCount(105);
  await expect(log(a).getByText("Queued")).toHaveCount(105);
});
