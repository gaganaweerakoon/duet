import { expect, test } from "@playwright/test";

test("validate a local time, keep a draft on Back and cancel a pending message after reload", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.goto("/#chat");
  const open = async () => {
    await page.getByRole("button", { name: "Menu" }).tap();
    await page.getByRole("button", { name: /Scheduled messages/ }).tap();
  };
  const text = "Sunset picnic at the beach";
  const draft = page.getByLabel("Message", { exact: true });
  await draft.fill(text);
  await open();
  await expect(page.getByLabel("Message to schedule")).toHaveValue(text);
  const submit = page.getByRole("button", {
    name: "Schedule message",
    exact: true,
  });
  await page.getByLabel("Date and time").fill("2001-01-01T11:00");
  await expect(page.getByText("Choose a future time.")).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.goBack();
  await expect(draft).toHaveValue(text);
  await open();
  await page.getByLabel("Date and time").fill("2099-03-01T16:30");
  await submit.tap();
  await expect(draft).toHaveValue("");
  await page.reload();
  await open();
  const pending = page.getByRole("region", { name: "Pending messages" });
  await expect(pending.getByText(text)).toHaveCount(1);
  await expect(pending).toContainText("2099");
  await page.getByRole("button", { name: "Cancel message" }).tap();
  await expect(pending).toContainText("No messages scheduled");
  await page.reload();
  await open();
  await expect(pending).toContainText("Pending · 0");
});

test("a double activation while offline creates only one pending draft", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.goto("/#chat");
  const menu = page.getByRole("button", { name: "Menu" });
  await page.getByRole("button", { name: "Back to chats" }).tap();
  await page.getByRole("button", { name: "Settings" }).tap();
  await page.getByRole("switch", { name: "Simulate offline" }).tap();
  await page.getByRole("button", { name: "Chats", exact: true }).tap();
  await page.getByRole("button", { name: /Scheduled messages/ }).tap();
  await expect(page.getByText(/wait until you reconnect/)).toBeVisible();
  await page.getByLabel("Message to schedule").fill("One reminder");
  await page
    .getByRole("button", { name: "Schedule message", exact: true })
    .dblclick();
  await expect(
    page.getByRole("button", { name: /Tap to reconnect/ }),
  ).toBeVisible();
  await menu.tap();
  await page.getByRole("button", { name: /Scheduled messages/ }).tap();
  await expect(
    page
      .getByRole("region", { name: "Pending messages" })
      .getByText("One reminder"),
  ).toHaveCount(1);
  await expect(page.getByText("Pending · 1")).toBeVisible();
});
