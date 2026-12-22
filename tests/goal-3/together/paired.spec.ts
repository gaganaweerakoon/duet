import { existsSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { drift, fixturePlayer, press, reading, share } from "./player";

test.skip(
  !["Shell", "Chat", "pair"].every((name) =>
    existsSync("src/paired/" + name + (name === "pair" ? ".ts" : ".tsx")),
  ),
  "Requires the combined Stage 3 build.",
);
const wait = { timeout: 18000 };
const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
async function shot(p: Page, name: string) {
  if (process.env.DUET_TOGETHER_SHOTS)
    await p.screenshot({
      path: process.env.DUET_TOGETHER_SHOTS + "/" + name + ".png",
      animations: "disabled",
    });
}
async function pair(a: Page, b: Page) {
  await a.goto("/");
  await a.getByLabel("Your name").fill("Sam");
  await press(a, "Create invitation");
  const code = await a.getByLabel("Invitation code").inputValue();
  await b.goto("/#invite=" + encodeURIComponent(code));
  await b.getByLabel("Your name").fill("Alex");
  await press(b, "Confirm and join");
  for (const p of [a, b])
    await expect(button(p, "The codes match")).toBeVisible(wait);
  const values = await Promise.all(
    [a, b].map((p) => p.locator(".d-safety strong").textContent()),
  );
  expect(!!values[0] && values[0] === values[1]).toBe(true);
  for (const p of [a, b]) await press(p, "The codes match");
}
test("real Pair without WebRTC · offline mood, concurrent Notes, hidden chat, listening and revocation", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(135000);
  const pages = await Promise.all(
    [360, 412].map((width) =>
      browser.newPage({
        baseURL,
        isMobile: true,
        hasTouch: true,
        viewport: { width, height: 800 },
      }),
    ),
  );
  const [a, b] = pages;
  const errors: string[] = [];
  try {
    for (const p of pages) {
      p.setDefaultTimeout(13000);
      await p.addInitScript(() =>
        Object.defineProperty(window, "RTCPeerConnection", {
          value: undefined,
        }),
      );
      p.on("pageerror", (e) => errors.push(e.message));
    }
    await pair(a, b);
    await a.context().setOffline(true);
    await button(a, /My mood/).tap();
    await button(a, /Cozy/).tap();
    await a.context().setOffline(false);
    await expect(
      b.getByRole("img", { name: /Partner mood.*Cozy/ }),
    ).toBeVisible(wait);
    await press(a, "Chat with Alex");
    await a
      .getByRole("textbox", { name: "Message", exact: true })
      .fill("/kiss");
    await press(a, "Send");
    await expect(a.getByText("You sent a kiss")).toBeVisible(wait);
    await expect(button(b, "Chat with Sam")).not.toContainText("/kiss");
    await press(b, "Chat with Sam");
    await expect(b.getByText("You got a kiss")).toBeVisible(wait);
    await expect(b.getByRole("log")).not.toContainText("/kiss");
    for (const p of pages) {
      await p.goBack();
      await press(p, "Us");
      await press(p, "Notes");
    }
    await a.getByLabel("New note").fill("A walk by the river");
    await press(a, "Add note");
    await expect(b.locator("article")).toContainText(
      "A walk by the river",
      wait,
    );
    for (const [i, p] of pages.entries()) {
      await press(p, "Edit note");
      await p
        .getByRole("textbox", { name: "Edit note" })
        .fill(i ? "Saturday by the river" : "Sunday by the river");
    }
    await Promise.all(pages.map((p) => press(p, "Save note")));
    await expect
      .poll(async () => {
        const [x, y] = await Promise.all(
          pages.map((p) => p.locator("article").textContent()),
        );
        return x === y && !!x && /day by the river/.test(x);
      }, wait)
      .toBe(true);
    await shot(b, "notes-412");
    for (const p of pages) {
      await p.reload();
      await press(p, "Us");
      await button(p, /Notes/).tap();
      await expect(p.locator("article")).toContainText(
        /day by the river/,
        wait,
      );
      await p.goBack();
      await expect(p.getByRole("dialog")).toHaveCount(0);
    }
    await shot(a, "us-360");
    const ar = await fixturePlayer(a);
    const br = await fixturePlayer(b);
    await press(a, "Listen together");
    await share(a);
    await expect(button(b, "Expand player")).toBeVisible(wait);
    expect(ar.length + br.length).toBe(0);
    await press(b, "Expand player");
    await shot(b, "consent-412");
    await press(a, "Allow YouTube");
    await press(a, "Play together");
    await press(b, "Allow YouTube");
    await expect(button(b, "Join playback").last()).toBeVisible(wait);
    await press(b, "Join playback");
    await expect(a.getByText(/Partner · playing/).first()).toBeVisible(wait);
    const late = await drift(a, b);
    await press(a, "Collapse player");
    await press(a, "Chats");
    await press(a, "Chat with Alex");
    await expect(a.locator("iframe")).toBeVisible();
    expect(await a.evaluate(() => (window as any).made)).toBe(1);
    await b.getByLabel("Seek together").press("PageUp");
    await expect.poll(() => reading(a), wait).toBeGreaterThan(20);
    const sought = await drift(a, b);
    console.log(
      "Real Pair, player fixture · drift ms",
      Math.round(late * 1000),
      Math.round(sought * 1000),
    );
    await press(b, "Pause together");
    await expect(a.getByText(/Paused ·/)).toBeVisible(wait);
    await a.goBack();
    await press(a, "Settings");
    await press(a, "End pairing");
    await press(a, "End pairing for both");
    for (const p of pages) {
      await expect(p.getByLabel("Your name")).toBeVisible(wait);
      await expect(p.locator("iframe")).toHaveCount(0);
      expect(
        await p.evaluate(
          () => (window as any).made === (window as any).destroyed,
        ),
      ).toBe(true);
    }
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
});

test("real Pair · late edit cannot undo deletion, independent plan fields and shared touch drawing", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120000);
  const pages = await Promise.all(
    [320, 412].map((width) =>
      browser.newPage({
        baseURL,
        isMobile: true,
        hasTouch: true,
        viewport: { width, height: 760 },
      }),
    ),
  );
  const [a, b] = pages;
  const close = async (p: Page) => {
    await p.goBack();
    await expect(p.getByRole("dialog")).toHaveCount(0);
  };
  try {
    for (const p of pages) {
      p.setDefaultTimeout(13000);
      await p.addInitScript(() =>
        Object.defineProperty(window, "RTCPeerConnection", {
          value: undefined,
        }),
      );
    }
    await pair(a, b);
    for (const p of pages) {
      await press(p, "Us");
      await press(p, "Notes");
    }
    await a.getByLabel("New note").fill("First idea");
    await press(a, "Add note");
    await expect(b.locator("article")).toHaveText("First idea", wait);
    await b.context().setOffline(true);
    await press(b, "Edit note");
    await b.getByRole("textbox", { name: "Edit note" }).fill("Offline edit");
    await press(b, "Save note");
    await expect(b.locator("article")).toHaveText("Offline edit");
    await press(a, "Delete note");
    await press(a, "Delete for both");
    await expect(a.locator("article")).toHaveCount(0);
    await b.context().setOffline(false);
    await expect(b.locator("article")).toHaveCount(0, wait);
    for (const p of pages) {
      await close(p);
      await press(p, "Bucket list");
    }
    await b.getByLabel("New plan").fill("See the stars");
    await press(b, "Add plan");
    await expect(a.getByRole("checkbox")).toBeVisible(wait);
    await press(a, "Edit plan");
    await a.getByRole("textbox", { name: "Edit plan" }).fill("Go stargazing");
    await Promise.all([press(a, "Save plan"), b.getByRole("checkbox").tap()]);
    for (const p of pages) {
      await expect(
        p.getByRole("checkbox", { name: "Go stargazing" }),
      ).toBeChecked(wait);
      await close(p);
      await press(p, "Draw together");
    }
    const paths = (p: Page) =>
      p.locator('svg[aria-label="Shared canvas"] path');
    async function stroke(p: Page, reverse = false) {
      const canvas = p.getByLabel("Shared canvas", { exact: true });
      await canvas.scrollIntoViewIfNeeded();
      const box = (await canvas.boundingBox())!;
      const session = await p.context().newCDPSession(p);
      try {
        for (let i = 0; i <= 30; i++) {
          const t = i / 30;
          await session.send("Input.dispatchTouchEvent", {
            type: i ? "touchMove" : "touchStart",
            touchPoints: [
              {
                x: box.x + box.width * (0.1 + 0.8 * t),
                y:
                  box.y +
                  box.height *
                    ((reverse ? 0.65 : 0.4) + Math.sin(t * Math.PI * 3) * 0.16),
              },
            ],
          });
        }
        await session.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      } finally {
        await session.detach();
      }
    }
    await stroke(a);
    await expect(paths(b)).toHaveCount(1, wait);
    await press(b, "Rose ink");
    await stroke(b, true);
    await expect(paths(a)).toHaveCount(2, wait);
    const curves = (p: Page) =>
      paths(p).evaluateAll((all) => all.map((path) => path.getAttribute("d")));
    expect(await curves(a)).toEqual(await curves(b));
    await shot(a, "drawing-320");
    await press(b, "Undo my stroke");
    await expect(paths(a)).toHaveCount(1, wait);
    await press(a, "Clear shared canvas");
    await press(a, "Clear for both");
    await expect(paths(b)).toHaveCount(0, wait);
    for (const p of pages) {
      await p.reload();
      await press(p, "Us");
      await button(p, /Bucket list/).tap();
      await expect(
        p.getByRole("checkbox", { name: "Go stargazing" }),
      ).toBeChecked(wait);
      await close(p);
      await press(p, "Notes");
      await expect(p.getByText("No notes yet")).toBeVisible();
      await close(p);
    }
    await press(a, "Settings");
    await press(a, "End pairing");
    await press(a, "End pairing for both");
    for (const p of pages)
      await expect(p.getByLabel("Your name")).toBeVisible(wait);
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
});

test("a real voice call interrupts both embeds across navigation and playback resynchronizes", async ({
  playwright,
  baseURL,
}) => {
  test.skip(
    !existsSync("src/paired/chat/call.ts"),
    "Requires the chat workspace call handler.",
  );
  test.setTimeout(110000);
  // Chromium supplies a generated microphone. Signaling, ICE and RTP stay real.
  const browser = await playwright.chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      ...(process.env.G3_SPKI
        ? ["--ignore-certificate-errors-spki-list=" + process.env.G3_SPKI]
        : []),
    ],
  });
  try {
    const pages = await Promise.all(
      [360, 412].map((width) =>
        browser.newPage({
          baseURL,
          isMobile: true,
          hasTouch: true,
          viewport: { width, height: 800 },
        }),
      ),
    );
    const [a, b] = pages;
    for (const p of pages) {
      p.setDefaultTimeout(14000);
      await fixturePlayer(p);
    }
    await pair(a, b);
    await press(a, "Us");
    await press(a, "Listen together");
    await share(a);
    await expect(button(b, "Expand player")).toBeVisible(wait);
    await press(a, "Allow YouTube");
    await press(a, "Play together");
    await press(b, "Expand player");
    await press(b, "Allow YouTube");
    await expect(button(b, "Join playback").last()).toBeVisible(wait);
    await press(b, "Join playback");
    await drift(a, b);
    await press(a, "Collapse player");
    await press(a, "Chats");
    await press(a, "Chat with Alex");
    await press(a, "Start voice call");
    await expect(button(b, "Answer")).toBeVisible(wait);
    for (const p of pages) await expect(p.locator("iframe")).toHaveCount(0);
    await press(b, "Answer");
    for (const p of pages) {
      await expect(p.getByText(/Live voice call/)).toBeVisible({
        timeout: 26000,
      });
      await expect
        .poll(
          () =>
            p
              .getByLabel("Partner stream")
              .evaluate((el: HTMLVideoElement) =>
                (el.srcObject as MediaStream)
                  ?.getAudioTracks()
                  .some((t) => !t.muted && t.readyState === "live"),
              ),
          wait,
        )
        .toBe(true);
    }
    await press(a, "Minimize call");
    await expect(a.locator("iframe")).toHaveCount(0);
    await press(b, "End call");
    for (const p of pages) {
      await expect(p.locator("iframe")).toHaveCount(1, wait);
      await expect(p.getByText(/Playing ·/)).toBeVisible(wait);
    }
    console.log(
      "Post-call fixture drift ms",
      Math.round((await drift(a, b)) * 1000),
    );
    await press(b, "Stop for both");
    for (const p of pages)
      await expect(p.locator("iframe")).toHaveCount(0, wait);
    await a.goBack();
    await press(a, "Settings");
    await press(a, "End pairing");
    await press(a, "End pairing for both");
    for (const p of pages)
      await expect(p.getByLabel("Your name")).toBeVisible(wait);
  } finally {
    await browser.close();
  }
});
