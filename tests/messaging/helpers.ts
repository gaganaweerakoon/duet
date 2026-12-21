import { expect, type Page, type Locator } from "@playwright/test";
import type { DB } from "../../src/model";

export const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });

export async function seed(p: Page, changes: Partial<DB>, count = 0) {
  await p.evaluate(
    async ({ changes, count }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("keyval-store");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction("keyval", "readwrite");
      const store = tx.objectStore("keyval");
      const data = store.get("duet-v1");
      data.onsuccess = () => {
        const state = { ...data.result, ...changes };
        if (count) {
          state.msgs = Array.from({ length: count }, (_, i) => ({
            id: "history-" + i,
            text: "Postcard number " + i,
            own: i % 3 === 1,
            type: "text",
            at: Date.now() - (count - i) * 60_000,
            status: "read",
          }));
        }
        store.put(state, "duet-v1");
      };
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { changes, count },
  );
  await p.reload();
  await expect(p.locator("#message")).toBeVisible();
}

export async function gesture(
  p: Page,
  locator: Locator,
  action: "swipe" | "scroll" | Locator,
) {
  await locator.scrollIntoViewIfNeeded();
  const box = (await locator.boundingBox())!;
  const c = await p.context().newCDPSession(p);
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await c.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  try {
    if (typeof action === "string") {
      for (const d of [12, 26, 47, 68, 85])
        await c.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            {
              x: x + (action === "swipe" ? d : d / 4),
              y: y + (action === "scroll" ? d : 0),
            },
          ],
        });
    } else {
      await expect(action).toBeVisible();
    }
  } finally {
    await c.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await c.detach();
  }
}
