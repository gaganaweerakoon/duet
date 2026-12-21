import { expect, test } from "@playwright/test";

test("search for an older message, jump precisely and dismiss actions with Back", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.goto("/");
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
  await match.locator(".bubble").tap();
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
