import { test, expect, type Page } from "@playwright/test";
import { button, seed } from "./helpers";

async function offline(p: Page) {
  await button(p, "Back to chats").tap();
  await button(p, "Settings").tap();
  await p.getByRole("switch", { name: "Simulate offline" }).tap();
  await button(p, "Chats").tap();
  await button(p, "Open chat with Mira").tap();
  await expect(button(p, /Tap to reconnect/)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.goto("/#chat");
  await expect(page.locator("#message")).toBeVisible();
});

test("offline draft and quote survive reload, two reconnects send once in receipt order", async ({
  page: p,
}) => {
  const field = p.locator("#message");
  const sent = p.locator(".message").filter({ hasText: "Save me a seat" });
  await offline(p);
  await p.getByText("Remember this beach?", { exact: true }).tap();
  await button(p, "Reply").tap();
  await field.fill("Save me a seat");
  await p.reload();
  await expect(field).toHaveValue("Save me a seat");
  await expect(p.getByText("Reply to Mira")).toBeVisible();
  await button(p, "Send").tap();
  await expect(sent.getByLabel("queued")).toHaveCount(1);
  await p.reload();
  await p.clock.fastForward(60_000);
  await expect(sent.getByLabel("queued")).toHaveCount(1);
  await button(p, /Tap to reconnect/).tap();
  for (const status of ["sent", "delivered", "read"]) {
    await expect(sent.getByLabel(status)).toHaveCount(1);
  }
  await offline(p);
  await button(p, /Tap to reconnect/).tap();
  await p.clock.fastForward(5000);
  await p.reload();
  await expect(sent).toHaveCount(1);
  await expect(sent.locator(".quote")).toContainText("Remember this beach?");
  await expect(sent.getByLabel("read")).toHaveCount(1);
  await expect(field).toHaveValue("");
});

test("overdue schedule is moved to history once on reopening", async ({
  page: p,
}) => {
  await button(p, "Menu").tap();
  await button(p, /Scheduled messages/).tap();
  await p.getByPlaceholder("Message to schedule").fill("Catch the sunrise");
  await button(p, "Schedule message").tap();
  const item = p.locator(".message").filter({ hasText: "Catch the sunrise" });
  await expect(p.getByText("Scheduled on this device")).toBeVisible();
  await expect(item).toHaveCount(0);
  await p.goto("about:blank");
  await p.clock.fastForward(3_700_000);
  await p.goto("/#chat");
  await expect(item).toHaveCount(1);
  await p.reload();
  await p.clock.fastForward(5_000);
  await expect(item).toHaveCount(1);
  await button(p, "Menu").tap();
  await button(p, /Scheduled messages/).tap();
  await expect(p.getByPlaceholder("Message to schedule")).toHaveValue("");
  await expect(button(p, "Cancel message")).toHaveCount(0);
});

test("reset cancels pending replies, queued messages and schedules", async ({
  page: p,
}) => {
  await button(p, "Menu").tap();
  await button(p, /Scheduled messages/).tap();
  await p.getByPlaceholder("Message to schedule").fill("Stale schedule");
  await button(p, "Schedule message").tap();
  await p.locator("#message").fill("Hello stale");
  await button(p, "Send").tap();
  await expect(p.getByText(/Typing…/)).toBeVisible();
  await offline(p);
  await p.locator("#message").fill("Unsent");
  await button(p, "Send").tap();
  await button(p, "Back to chats").tap();
  await button(p, "Settings").tap();
  await button(p, "Reset prototype").tap();
  await button(p, "Reset prototype").tap();
  await expect(p.getByText("Sample conversation restored")).toBeVisible();
  await p.clock.fastForward(4_000_000);
  await p.reload();
  await expect(p.locator("#message")).toHaveValue("");
  await expect(
    p.locator(".message").filter({ hasText: /Stale|Unsent|Hi you/i }),
  ).toHaveCount(0);
  await expect(button(p, /Tap to reconnect/)).toHaveCount(0);
});

test("in-app deadline, offline deferral, and duplicate schedule IDs reconcile once", async ({
  page: p,
}) => {
  const now = await p.evaluate(() => Date.now());
  const future = {
    id: "future",
    at: now,
    text: "Deferred",
    type: "text" as const,
    own: true,
    scheduled: now + 120_000,
  };
  const soon = {
    ...future,
    id: "soon",
    scheduled: now + 60_000,
    text: "On time",
  };
  await seed(p, { autorespond: false, schedule: [future, soon, soon] });
  await p.clock.fastForward(65_000);
  await expect(p.locator("#soon")).toHaveCount(1);
  await expect(p.locator("#future")).toHaveCount(0);
  await offline(p);
  await p.clock.fastForward(65_000);
  await p.reload();
  await expect(p.locator("#future")).toHaveCount(0);
  await button(p, /Tap to reconnect/).tap();
  await expect(p.locator("#future")).toHaveCount(1);
  await p.reload();
  await expect(p.locator("#soon")).toHaveCount(1);
  await expect(p.locator("#future")).toHaveCount(1);
});

test("a schedule firing during a viewer leaves the earlier message in place", async ({
  page: p,
}) => {
  const now = await p.evaluate(() => Date.now());
  await seed(p, {
    autorespond: false,
    schedule: [
      {
        id: "scheduled",
        type: "text",
        text: "Coming home",
        own: true,
        at: now,
        scheduled: now + 60_000,
      },
    ],
  });
  const photo = button(p, "Open Photo").first();
  await photo.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(button(p, "Latest message")).toBeVisible();
  const position = () => p.locator(".timeline").evaluate((el) => el.scrollTop);
  const before = await position();
  await photo.tap();
  await expect(button(p, "Zoom in")).toBeVisible();
  await p.clock.fastForward(61_000);
  await p.goBack();
  await expect(button(p, "1 new message")).toBeVisible();
  expect(Math.abs((await position()) - before)).toBeLessThanOrEqual(1);
  await button(p, "1 new message").tap();
  await expect(p.locator("#scheduled")).toBeInViewport();
});
