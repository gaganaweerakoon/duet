import { expect, test } from "@playwright/test";

test("search for an older message, jump precisely and dismiss actions with Back", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.goto("/#chat");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Menu").tap();
  await button("Search chat").tap();
  const query = page.getByLabel("Search messages");
  await query.fill("No sample matches this");
  await expect(page.getByText("No messages found")).toBeVisible();
  await button("Clear search").tap();
  await expect(query).toBeFocused();
  await query.fill("ROAD trip");
  await expect(page.getByRole("mark")).toHaveText("road trip");
  await page.getByRole("button", { name: /Mira .*Found the playlist/ }).tap();
  const match = page
    .locator(".message")
    .filter({ hasText: "Found the playlist" });
  await expect(match).toHaveClass(/flash/);
  await expect(match).toBeInViewport({ ratio: 0.9 });
  await expect(match.locator(".bubble")).toBeFocused();
  await page.keyboard.press("Enter");
  await button("Message info").tap();
  await expect(page.getByRole("dialog")).toContainText("Received");
  await page.goBack();
  await expect(match.locator(".bubble")).toBeFocused();
  await page.keyboard.press("Enter");
  await button("Delete").tap();
  await expect(button("Cancel")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(match).toBeInViewport();
});

test("replace a pin deliberately, cancel once, and remove it with the message", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.goto("/#chat");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).tap();
  const first = "Remember this beach?",
    second = "Let’s go back this weekend.";
  await page.getByText(first, { exact: true }).tap();
  await tap("Pin");
  await expect(
    page.getByRole("button", { name: "Pinned message: " + first, exact: true }),
  ).toBeVisible();
  await page.getByText(second, { exact: true }).tap();
  await tap("Pin");
  await expect(page.getByText("Replace pinned message?")).toBeVisible();
  await tap("Cancel");
  await tap("Close");
  await expect(
    page.getByRole("button", { name: "Pinned message: " + first, exact: true }),
  ).toBeVisible();
  await page.getByText(second, { exact: true }).tap();
  await tap("Pin");
  await tap("Replace pin");
  await expect(
    page.getByRole("button", {
      name: "Pinned message: " + second,
      exact: true,
    }),
  ).toBeVisible();
  await page
    .locator(".message")
    .filter({ hasText: second })
    .locator(".bubble")
    .tap();
  await tap("Delete");
  await tap("Delete for me");
  await expect(
    page.getByRole("button", { name: "Unpin", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText(second, { exact: true })).toHaveCount(0);
});
