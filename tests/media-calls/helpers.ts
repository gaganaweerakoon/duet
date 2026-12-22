import { expect, type Page } from "@playwright/test";
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
export const tap = (page: Page, name: string | RegExp) =>
  button(page, name).tap();
export async function start(page: Page) {
  page.setDefaultTimeout(15000);
  await page.goto("/#chat");
  await expect(page.locator("#message")).toBeVisible();
}
export async function upload(
  page: Page,
  attachment: Parameters<ReturnType<Page["locator"]>["setInputFiles"]>[0],
) {
  await tap(page, "Attach");
  await tap(page, "Gallery");
  await page.getByLabel("Choose attachment").setInputFiles(attachment);
}
