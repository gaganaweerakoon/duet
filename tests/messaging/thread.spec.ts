import { test, expect } from "@playwright/test";
import { button, gesture, seed } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#message")).toBeVisible();
});

test("vertical scrolling, hold over a photo, swipe, emoji, cancel and deleted quote", async ({
  page: p,
}) => {
  const photo = button(p, "Open Last summer");
  const field = p.locator("#message");
  const timeline = p.locator(".timeline");
  const top = await timeline.evaluate((el) => el.scrollTop);
  await gesture(p, photo, "scroll");
  await expect
    .poll(() => timeline.evaluate((el) => el.scrollTop))
    .toBeLessThan(top);
  await expect(p.getByText("Reply to Mira")).toHaveCount(0);
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await button(p, "Latest message").tap();
  await gesture(p, photo, button(p, "React 🔥"));
  await button(p, "React 🔥").tap();
  const reaction = p.locator(".reaction").filter({ hasText: "🔥" });
  await expect(reaction).toHaveCount(1);
  await expect(button(p, "Zoom in")).toHaveCount(0);
  await reaction.tap();
  await expect(reaction).toHaveCount(0);
  await gesture(p, photo, "swipe");
  await expect(p.getByText("Reply to Mira")).toBeVisible();
  await field.fill("New line\n🌊");
  await field.press("Escape");
  await expect(p.getByText("Reply to Mira")).toHaveCount(0);
  await expect(field).toHaveValue("New line\n🌊");
  const original = p
    .getByText("The one with the tiny café?", { exact: true })
    .first();
  await original.tap();
  await button(p, "Reply").tap();
  await button(p, "Send").tap();
  await expect(p.locator(".message .quote")).toContainText("tiny café");
  await p.locator(".message .quote").tap();
  await expect(p.locator(".message.flash")).toContainText("tiny café");
  await original.tap();
  await button(p, "Edit").tap();
  await field.fill("The lighthouse");
  await button(p, "Save edit").tap();
  await expect(p.locator(".message .quote")).toContainText("The lighthouse");
  await p.getByText("The lighthouse", { exact: true }).first().tap();
  await button(p, "Delete").tap();
  await button(p, "Delete for both").tap();
  await expect(p.locator(".message .quote")).toBeDisabled();
  await expect(p.locator(".message .quote")).toHaveText("Message removed");
  await p.reload();
  await expect(p.locator(".message .quote")).toHaveText("Message removed");
});

test("reading position survives viewer Back, new replies and keyboard resizing", async ({
  page: p,
}) => {
  const timeline = p.locator(".timeline");
  const image = button(p, "Open Photo").first();
  await p.locator("#message").fill("Hello old photos");
  await button(p, "Send").tap();
  await image.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(button(p, "Latest message")).toBeVisible();
  const position = () => timeline.evaluate((el) => el.scrollTop);
  const before = await position();
  await image.tap();
  await expect(button(p, "Zoom in")).toBeVisible();
  await p.goBack();
  await expect(p.getByText("1 new message")).toBeAttached();
  expect(Math.abs((await position()) - before)).toBeLessThanOrEqual(1);
  await p.setViewportSize({ width: 390, height: 400 });
  await p.locator("#message").fill("A\nB\nC\nD\nE\nF\nG");
  await expect(button(p, "Send")).toBeInViewport();
  expect(Math.abs((await position()) - before)).toBeLessThanOrEqual(1);
  await button(p, "Latest message").tap();
  await expect(
    p.getByText("Hi you ☀️", { exact: true }).first(),
  ).toBeInViewport();
  await expect(button(p, "Latest message")).toHaveCount(0);
});

test("5,000 local messages page without losing the anchor, pin jump or draft", async ({
  page: p,
}) => {
  await seed(p, { pinned: "history-23", autorespond: false }, 5000);
  const latest = p.getByText("Postcard number 4999", { exact: true });
  await expect(latest).toBeInViewport();
  const count = await p.locator(".message").count();
  expect(count).toBeLessThanOrEqual(180);
  const t = await p.evaluate(() => performance.now());
  await p.locator("#message").fill("Draft in a long thread");
  await button(p, /Pinned message/).tap();
  await expect(p.locator("#history-23")).toBeInViewport();
  console.log(
    "5,000 messages,",
    count,
    "mounted, fill + pin jump and assertion (ms)",
    Math.round((await p.evaluate(() => performance.now())) - t),
  );
  await button(p, "Latest message").tap();
  await expect(latest).toBeInViewport();
  await p.locator(".timeline").evaluate((el) => (el.scrollTop = 0));
  await expect(p.locator("#history-4760")).toHaveCount(1);
  await expect(p.locator("#history-4820")).toBeInViewport();
  await expect(p.locator("#message")).toHaveValue("Draft in a long thread");
  await button(p, "Send").tap();
  await expect(p.getByText("Draft in a long thread")).toBeInViewport();
});

test("keyboard actions and edits stay stable during a simulated response", async ({
  page: p,
}) => {
  const field = p.locator("#message");
  await field.fill("Hi there");
  await field.press("Control+Enter");
  const row = p.locator(".message").filter({ hasText: "Hi there" });
  await row.locator(".bubble").press("Space");
  await button(p, "React 🥰").press("Enter");
  await expect(row.locator(".reaction")).toHaveText("🥰");
  await row.locator(".bubble").press("Enter");
  await button(p, "Edit").press("Enter");
  await field.fill("Hello from home");
  await expect(p.getByText("Hi you ☀️")).toBeVisible({ timeout: 8000 });
  await expect(field).toHaveValue("Hello from home");
  await field.press("Control+Enter");
  await p.reload();
  const edited = p.locator(".message").filter({ hasText: "Hello from home" });
  await expect(edited.locator(".reaction")).toHaveText("🥰");
  await expect(edited.locator(".meta")).toContainText("Edited");
});

test("hold Send then Back, rapid taps, and a narrow landscape composer", async ({
  page: p,
}) => {
  const field = p.locator("#message");
  await field.fill("Single send 🌞");
  await gesture(p, button(p, "Send"), button(p, "Schedule message"));
  await p.goBack();
  await expect(field).toHaveValue("Single send 🌞");
  const row = p.locator(".message").filter({ hasText: "Single send" });
  await expect(row).toHaveCount(0);
  const box = (await button(p, "Send").boundingBox())!;
  for (let i = 0; i < 2; i++)
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(row).toHaveCount(1);
  await expect(field).toHaveValue("");
  await p.setViewportSize({ width: 760, height: 360 });
  await field.fill("One\nTwo\nThree\nFour\nFive");
  await expect(button(p, "Send")).toBeInViewport();
  await expect(field).toBeInViewport();
  await expect(p.locator(".timeline")).toBeInViewport();
});
