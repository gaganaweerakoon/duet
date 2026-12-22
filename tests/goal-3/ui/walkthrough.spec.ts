import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { button, launch, message, tap } from "./devices";

test.skip(
  !["pair.ts", "Music.tsx", "Together.tsx", "chat/Stickers.tsx"].every((name) =>
    existsSync("src/paired/" + name),
  ),
  "Requires all Stage 3 workspaces.",
);
test.setTimeout(100000);

async function capture(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (a) => (a.effect?.getComputedTiming().endTime ?? Infinity) < 2000,
        )
        .map((a) => a.finished),
    );
  });
  const overflow = await page.evaluate(() =>
    [
      document.documentElement,
      ...document.querySelectorAll<HTMLElement>(
        ".d-header,.d-body,.d-welcome,.d-chat,.d-tabs,dialog[open],[role=dialog]",
      ),
    ].some((el) => el.scrollWidth > el.clientWidth + 1),
  );
  expect(overflow).toBe(false);
  const dir = process.env.DUET_UI_EVIDENCE;
  if (dir)
    await page.screenshot({
      path: dir + "/" + page.viewportSize()!.width + "/" + name + ".png",
      mask: [page.locator(".d-code:visible,.d-safety strong:visible")],
      maskColor: "#405b52",
      animations: "disabled",
    });
}
for (const width of [360, 412])
  test(
    "live UI walkthrough at " + width + " CSS pixels",
    async ({ browser, baseURL }) => {
      const a = await launch(browser, baseURL, width),
        b = await launch(browser, baseURL);
      const errors: string[] = [];
      for (const p of [a, b]) {
        p.on("pageerror", (e) => errors.push(e.name));
        p.on("request", (r) => {
          if (/youtube|ytimg/.test(new URL(r.url()).hostname))
            errors.push("Unconsented media");
        });
      }
      try {
        await a.setViewportSize({ width, height: width === 360 ? 760 : 892 });
        await a.goto("/");
        await a.getByLabel("Your name").waitFor();
        await capture(a, "01-fresh");
        await a.getByLabel("Your name").fill("Alex");
        await tap(a, "Create invitation");
        const code = await a.getByLabel("Invitation code").inputValue();
        await capture(a, "02-pairing");
        await b.goto("/#invite=" + encodeURIComponent(code));
        await b.getByLabel("Your name").fill("Sam");
        await tap(b, "Confirm and join");
        await button(a, "The codes match").waitFor();
        const proof = await a.locator(".d-safety strong").textContent();
        expect(
          !!proof &&
            proof === (await b.locator(".d-safety strong").textContent()),
        ).toBe(true);
        for (const p of [a, b]) await tap(p, "The codes match");
        await tap(b, /My mood/);
        await tap(b, /Sunny/);
        await expect(
          a.getByRole("img", { name: /Partner mood.*Sunny/ }),
        ).toBeVisible({ timeout: 16000 });
        await tap(a, "Chat with Sam");
        await expect(a.getByRole("log")).toContainText(/No messages yet/i);
        await capture(a, "03-empty-chat");
        await tap(b, "Chat with Alex");
        await message(b, "Tea by the lake tonight?");
        await expect(a.getByRole("log")).toContainText(
          "Tea by the lake tonight?",
          { timeout: 15000 },
        );
        await message(a, "Yes! I’ll bring the flask.");
        await expect(b.getByRole("log")).toContainText(
          "I’ll bring the flask.",
          { timeout: 15000 },
        );
        await tap(a, "Stickers");
        await a
          .getByLabel("Sticker source")
          .setInputFiles("public/brand/duet-icon-512.png");
        await a.getByLabel("Sticker text").fill("Us");
        await tap(a, "Save sticker");
        await button(a, /Send sticker /)
          .first()
          .waitFor();
        await capture(a, "05-stickers");
        await button(a, /Send sticker /)
          .first()
          .tap();
        await expect(b.getByRole("log").getByAltText("Sticker")).toBeVisible({
          timeout: 20000,
        });
        const sticker = b.getByRole("log").getByAltText("Sticker");
        await sticker.evaluate((el: HTMLImageElement) => el.decode());
        const box = (await sticker.boundingBox())!;
        const touch = await b.context().newCDPSession(b);
        try {
          for (let step = 0; step <= 8; step++) {
            await touch.send("Input.dispatchTouchEvent", {
              type: step ? "touchMove" : "touchStart",
              touchPoints: [
                {
                  x: box.x + box.width / 2 + step * 11,
                  y: box.y + box.height / 2,
                },
              ],
            });
          }
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
          });
        } finally {
          await touch.detach();
        }
        await expect(b.getByText(/Replying to .*Sticker/)).toBeVisible();
        // Chrome can suppress an immediate synthetic tap within the swipe.
        // Enter the reply over multiple keystrokes, then use the touch target.
        const reply = b.getByLabel("Message", { exact: true });
        await expect(reply).toBeFocused();
        await reply.pressSequentially("See you at six", { delay: 45 });
        await tap(b, "Send");
        await expect(reply).toHaveValue("");
        await expect(a.getByRole("log")).toContainText("See you at six", {
          timeout: 15000,
        });
        await expect(
          a.getByRole("log").getByRole("button", { name: "Sticker" }),
        ).toHaveCount(1);
        await capture(a, "04-active-chat");
        await a.goBack();
        await tap(a, "Us");
        await expect(button(a, "Notes")).toBeVisible();
        await expect(a.getByText("Thinking of you")).toHaveCount(0);
        await capture(a, "07-us");
        await tap(a, /Listen together/i);
        await a
          .getByLabel("YouTube Music song link")
          .fill("https://music.youtube.com/watch?v=OPf0YbXqDm0");
        await tap(a, "Share song");
        await expect(button(a, "Allow YouTube")).toBeVisible();
        await expect(
          b.getByRole("region", { name: /Listen together/i }),
        ).toBeVisible({ timeout: 16000 });
        await capture(a, "06-listening");
        await a.goBack();
        await tap(a, "Chats");
        await expect(button(a, "Chat with Sam")).toHaveAccessibleDescription(
          /See you at six/,
        );
        await capture(a, "09-home");
        await tap(a, "Settings");
        await tap(a, /Appearance/);
        await tap(a, "Dark");
        await a.goBack();
        await tap(a, "End pairing");
        await expect(button(a, "Keep pairing")).toBeFocused();
        await capture(a, "08-confirmation");
        await tap(a, "End pairing for both");
        for (const p of [a, b])
          await expect(p.getByLabel("Your name")).toBeVisible({
            timeout: 24000,
          });
        expect(errors).toEqual([]);
      } finally {
        await Promise.all([a.close(), b.close()]);
      }
    },
  );
