import { test, expect } from "@playwright/test";
import { button, openUs, saved, tap } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await openUs(page);
});

test("multiline notes, edit cancellation, read more, undo and reload", async ({
  page,
}) => {
  await tap(page, /Love notes/);
  const draft = page.getByRole("textbox", { name: "New note" });
  await draft.fill("   \n");
  await expect(button(page, "Leave note")).toBeDisabled();
  await expect(button(page, "Edit note")).toHaveCount(0);
  await draft.fill("Dinner\nby the sea");
  await tap(page, "Leave note");
  await tap(page, "Edit note");
  const editor = page.getByRole("textbox", { name: "Edit note" });
  await expect(editor).toHaveValue("Dinner\nby the sea");
  await editor.fill("Discard");
  await editor.press("Escape");
  await tap(page, "Edit note");
  await expect(editor).toHaveValue("Dinner\nby the sea");
  const text = "Dinner at sunset\n" + "🌊".repeat(200);
  await editor.fill(text);
  await tap(page, "Save note");
  await tap(page, "Read more");
  await expect(button(page, "Show less")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  expect(
    await page
      .locator(".experiences")
      .evaluate((el) => el.scrollWidth === el.clientWidth),
  ).toBe(true);
  await tap(page, "Delete note");
  await expect(page.getByText(/Dinner at sunset/)).toHaveCount(0);
  await tap(page, "Undo");
  await expect(page.getByText(/Dinner at sunset/)).toBeVisible();
  await expect.poll(async () => (await saved(page))?.notes[0]?.text).toBe(text);
  await page.reload();
  await openUs(page);
  await tap(page, /Love notes.*Dinner at sunset/);
  await tap(page, "Edit note");
  await expect(editor).toHaveValue(text);
});

test("add, edit, complete, filter, reopen and restore a plan before resetting", async ({
  page,
}) => {
  await tap(page, /Bucket list/);
  const input = page.getByRole("textbox", { name: "New plan" });
  await input.fill("  ");
  await expect(button(page, "Add to list")).toBeDisabled();
  await input.fill("Sunset picnic");
  await tap(page, "Add to list");
  await expect(page.getByText("4 left")).toBeVisible();
  await button(page, "Edit plan").first().tap();
  await page
    .getByRole("textbox", { name: "Edit plan" })
    .fill("Picnic on the pier");
  await tap(page, "Save plan");
  const plan = page.getByRole("checkbox", { name: "Picnic on the pier" });
  await plan.tap();
  await tap(page, "To do");
  await expect(plan).toHaveCount(0);
  await expect(page.getByText("3 left")).toBeVisible();
  await tap(page, "Done");
  await expect(plan).toBeChecked();
  await plan.tap();
  await tap(page, "All");
  await expect(plan).not.toBeChecked();
  await button(page, "Edit plan").first().tap();
  await tap(page, "Remove item");
  await expect(plan).toHaveCount(0);
  await input.fill("Buy a kite");
  await input.press("Enter");
  await tap(page, "Undo");
  await expect(page.getByRole("checkbox").nth(1)).toHaveAccessibleName(
    "Picnic on the pier",
  );
  await expect
    .poll(async () => (await saved(page))?.list[1]?.text)
    .toBe("Picnic on the pier");
  await page.reload();
  await openUs(page);
  await tap(page, /Bucket list.*Buy a kite/);
  await expect(plan).not.toBeChecked();
  await expect(page.getByText("5 left")).toBeVisible();
  await page.goBack();
  await tap(page, /Love notes/);
  await page
    .getByRole("textbox", { name: "New note" })
    .fill("Remember the picnic");
  await tap(page, "Leave note");
  await tap(page, "Back");
  await tap(page, /My mood/);
  await tap(page, /Happy/);
  await tap(page, "Back");
  await tap(page, "Menu");
  await tap(page, "Settings");
  await tap(page, "Reset prototype");
  await tap(page, "Reset prototype");
  await expect(button(page, "Us")).toBeVisible();
  await expect.poll(async () => (await saved(page))?.list.length).toBe(4);
  await page.reload();
  await openUs(page);
  await expect(button(page, /My mood.*Cozy/)).toBeVisible();
  await tap(page, /Bucket list/);
  await expect(plan).toHaveCount(0);
  await expect(page.getByText("3 left")).toBeVisible();
  await tap(page, "Back");
  await tap(page, /Love notes/);
  await expect(page.getByText("Remember the picnic")).toHaveCount(0);
});

test("copy a plan into an editable note and search without losing the composer draft", async ({
  page,
}) => {
  await tap(page, /Bucket list/);
  await button(page, "Edit plan").first().tap();
  await tap(page, "Write a note from this plan");
  const draft = page.getByRole("textbox", { name: "New note" });
  await expect(draft).toHaveValue("Watch the sunrise by the sea");
  await draft.fill("Sunrise by the sea at six?");
  await tap(page, "Leave note");
  await tap(page, "Cancel");
  await expect(
    page.getByRole("checkbox", { name: "Watch the sunrise by the sea" }),
  ).toBeVisible();
  await tap(page, "Back");
  await tap(page, /Love notes.*Sunrise/);
  await draft.fill("Keep this draft");
  await tap(page, "Search notes");
  const query = page.getByRole("searchbox", { name: "Search notes" });
  await query.fill("SEA AT SIX");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByText("Sunrise by the sea at six?")).toBeVisible();
  await query.fill("Nothing like this");
  await expect(page.getByText("No matching notes")).toBeVisible();
  await tap(page, "Close note search");
  await expect(draft).toHaveValue("Keep this draft");
});
