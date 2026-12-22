import { test, expect, type BrowserContext } from "@playwright/test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { button, disableRtc, message, pairPages, tap } from "./devices";

test.skip(
  !existsSync("src/paired/pair.ts") || !existsSync("src/paired/Chat.tsx"),
  "Requires the real relay and chat.",
);
test("two closed browsers retain their pairing and offline queue while a third cannot claim it", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(130000);
  // These are private temporary user data directories, never test attachments.
  const root = await mkdtemp(join(tmpdir(), "duet-mobile-"));
  const open = new Set<BrowserContext>();
  async function phone(id: "a" | "b" | "third") {
    const context = await playwright.chromium.launchPersistentContext(
      join(root, id),
      {
        executablePath: process.env.DUET_CHROME,
        baseURL,
        viewport: { width: id === "a" ? 360 : 412, height: 780 },
        isMobile: true,
        hasTouch: true,
      },
    );
    open.add(context);
    context.on("close", () => open.delete(context));
    const page = context.pages()[0] ?? (await context.newPage());
    page.setDefaultTimeout(18000);
    await disableRtc(page);
    return page;
  }
  const close = async () => Promise.all([...open].map((c) => c.close()));
  try {
    const first = await phone("a"),
      second = await phone("b");
    const invite = await pairPages(first, second);
    await tap(first, "Chat with Robin");
    await tap(second, "Chat with River");
    await message(second, "Bring the blanket");
    await expect(first.getByRole("log")).toContainText("Bring the blanket", {
      timeout: 18000,
    });
    await first.context().setOffline(true);
    await message(first, "Packed already");
    await expect(first.getByRole("log")).toContainText("Packed already");
    await expect(second.getByRole("log")).not.toContainText("Packed already");
    await close();

    const third = await phone("third");
    await third.goto("/");
    await third.getByLabel("Your name").fill("Taylor");
    await tap(third, "Join with an invitation");
    await third.getByLabel("Invitation", { exact: true }).fill(invite);
    await tap(third, "Review invitation");
    await tap(third, "Confirm and join");
    await expect(third.getByRole("alert")).toContainText(/already used/, {
      timeout: 18000,
    });
    await expect(button(third, "The codes match")).toHaveCount(0);
    await close();

    const a = await phone("a"),
      b = await phone("b");
    await Promise.all([a.goto("/"), b.goto("/")]);
    for (const [page, name] of [
      [a, "Robin"],
      [b, "River"],
    ] as const) {
      await tap(page, "Chat with " + name);
      const log = page.getByRole("log");
      for (const text of ["Bring the blanket", "Packed already"])
        await expect(log.getByText(text, { exact: true })).toHaveCount(1, {
          timeout: 22000,
        });
    }
    await b.goBack();
    await tap(b, "Settings");
    await tap(b, "End pairing");
    await tap(b, "End pairing for both");
    for (const page of [a, b])
      await expect(page.getByLabel("Your name")).toBeVisible({
        timeout: 22000,
      });
  } finally {
    await close();
    await rm(root, { recursive: true, force: true });
  }
});
