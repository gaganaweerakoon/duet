import { expect } from "@playwright/test";
import { bubble, click, field, log, pair, send, test } from "./peers";

// The headless shell always reports focused. Use full Chromium for real tab focus.
test.use({ channel: "chromium" });
test("read only after native tab refocus", async ({ peers: [a, b] }) => {
  await pair(a, b);
  const c = await a.context().newCDPSession(a);
  await c.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  const other = await a.context().newPage();
  await other.bringToFront();
  await expect.poll(() => a.evaluate(() => document.hasFocus())).toBe(false);
  await send(b, "Unfocused tab");
  await expect(bubble(b, "Unfocused tab")).toContainText("Delivered");
  await send(b, "Second delivery");
  await expect(bubble(b, "Second delivery")).toContainText("Delivered");
  await expect(log(b).getByText(/Read/)).toHaveCount(0);
  await a.bringToFront();
  await expect.poll(() => a.evaluate(() => document.hasFocus())).toBe(true);
  await expect(log(b).getByText(/Read/)).toHaveCount(2);
  await other.close();
  await c.detach();
});
