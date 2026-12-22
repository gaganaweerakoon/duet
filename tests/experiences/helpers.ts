import { expect, type Page } from "@playwright/test";

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

export const tap = (page: Page, name: string | RegExp) =>
  button(page, name).tap();

export async function openUs(page: Page) {
  if (page.url().endsWith("#chat")) await tap(page, "Back to chats");
  await tap(page, "Us");
  await expect(
    page.getByRole("heading", { name: "Us", exact: true }),
  ).toBeVisible();
}

// Model writes are asynchronous. Verify actual persistence before navigating
// away so an in-flight transaction cannot be aborted by the test's reload.
export function saved(page: Page) {
  return page.evaluate(
    () =>
      new Promise<import("../../src/model").DB | undefined>(
        (resolve, reject) => {
          const open = indexedDB.open("keyval-store");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const read = db
              .transaction("keyval", "readonly")
              .objectStore("keyval")
              .get("duet-v1");
            read.onsuccess = () => resolve(read.result);
            read.onerror = () => reject(read.error);
            db.close();
          };
        },
      ),
  );
}
