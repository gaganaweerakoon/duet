import { expect, type Page } from "@playwright/test";

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

export const tap = (page: Page, name: string | RegExp) =>
  button(page, name).tap();

export async function openUs(page: Page) {
  await tap(page, "Us");
  await expect(
    page.getByRole("heading", { name: "Us", exact: true }),
  ).toBeVisible();
}
