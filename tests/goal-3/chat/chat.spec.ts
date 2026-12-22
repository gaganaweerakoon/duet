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
