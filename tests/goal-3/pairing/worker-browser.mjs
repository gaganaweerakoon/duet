// Optional end-to-end release proof using only the packaged Worker and D1.
// Test images and text are synthetic. Do not capture invitation or safety codes.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import assert from "node:assert/strict";

export async function checkBrowser(url) {
  const browser = await chromium.launch();
  const issues = [];
  const screenshot = async (p, name) => {
    await p.evaluate(() => document.fonts.ready);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.DUET_EVIDENCE)
      await p.screenshot({
        path: resolve(process.env.DUET_EVIDENCE, name + ".png"),
        animations: "disabled",
      });
  };
  const tap = (p, name) =>
    p.getByRole("button", { name, exact: typeof name === "string" }).tap();
  const text = async (p, value) => {
    await p.getByLabel("Message", { exact: true }).fill(value);
    await tap(p, "Send");
  };
  try {
    const [a, b] = await Promise.all(
      [360, 412].map(async (width) => {
        const p = await browser.newPage({
          viewport: { width, height: 800 },
          isMobile: true,
          hasTouch: true,
          ignoreHTTPSErrors: true,
        });
        p.setDefaultTimeout(18000);
        p.on("pageerror", (e) => issues.push(e.name));
        await p.addInitScript(() =>
          Object.defineProperty(window, "RTCPeerConnection", {
            value: undefined,
          }),
        );
        await p.goto(url);
        await p.getByLabel("Your name").waitFor();
        assert(
          await p.evaluate(
            () =>
              location.protocol === "https:" &&
              isSecureContext &&
              typeof RTCPeerConnection === "undefined",
          ),
        );
        return p;
      }),
    );
    await screenshot(a, "launch-360");
    await a.getByLabel("Your name").fill("Rowan");
    await tap(a, "Create invitation");
    const invite = await a.getByLabel("Invitation code").inputValue();
    await b.getByLabel("Your name").fill("Robin");
    await tap(b, "Join with an invitation");
    await b.getByLabel("Invitation", { exact: true }).fill(invite);
    await tap(b, "Review invitation");
    await tap(b, "Confirm and join");
    for (const p of [a, b]) await p.locator(".d-safety strong").waitFor();
    const check = await a.locator(".d-safety strong").textContent();
    assert(
      check && check === (await b.locator(".d-safety strong").textContent()),
    );
    for (const p of [a, b]) await tap(p, "The codes match");
    await tap(a, "Chat with Robin");
    await tap(b, "Chat with Rowan");
    await screenshot(b, "empty-412");
    await text(a, "Meet at the bay tomorrow?");
    await expect(b.getByRole("log")).toContainText(
      "Meet at the bay tomorrow?",
      { timeout: 15000 },
    );
    await tap(b, "Stickers");
    await b.getByLabel("Sticker source").setInputFiles("public/images/bay.jpg");
    await b.getByLabel("Sticker text").fill("See you!");
    await b.getByRole("link", { name: "Export WebP" }).waitFor();
    await tap(b, "Save sticker");
    await b.getByRole("button", { name: /Send sticker Custom/ }).waitFor();
    await screenshot(b, "tray-412");
    await tap(b, /Send sticker Custom/);
    const sticker = a.getByRole("log").getByAltText("Sticker").last();
    await sticker.waitFor();
    await sticker.evaluate((el) => el.decode());
    const box = await sticker.boundingBox();
    const cdp = await a.context().newCDPSession(a);
    const x = Math.min(box.x + box.width / 2, 240),
      y = box.y + box.height / 2;
    for (let i = 0; i <= 8; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: i ? "touchMove" : "touchStart",
        touchPoints: [{ x: x + i * 11, y }],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
    await a.getByText(/Replying to .*Sticker/).waitFor();
    await screenshot(a, "reply-360");
    await text(a, "I’ll bring the picnic.");
    await expect(b.getByRole("log")).toContainText("I’ll bring the picnic.", {
      timeout: 15000,
    });
    await text(b, "See you at nine!");
    await expect(a.getByRole("log")).toContainText("See you at nine!", {
      timeout: 15000,
    });
    await screenshot(b, "chat-412");
    await Promise.all([a.reload(), b.reload()]);
    await tap(a, "Chat with Robin");
    await tap(b, "Chat with Rowan");
    for (const p of [a, b]) {
      await p.getByRole("log").getByAltText("Sticker").last().waitFor();
      await expect(p.getByRole("log")).toContainText("I’ll bring the picnic.");
      await tap(p, "Back");
      await tap(p, "Us");
    }
    await screenshot(a, "us-360");
    for (const p of [a, b]) await tap(p, "Notes");
    await a.getByLabel("New note").fill("Bring a blanket");
    await tap(a, "Add note");
    await b.getByText("Bring a blanket", { exact: true }).waitFor();
    await screenshot(b, "notes-412");
    await a.reload();
    await tap(a, "Settings");
    await tap(a, "End pairing");
    await a.getByRole("dialog").waitFor();
    await screenshot(a, "unpair-360");
    await tap(a, "End pairing for both");
    for (const p of [a, b]) await p.getByLabel("Your name").waitFor();
    assert.deepEqual(issues, []);
    console.log(
      "PASS packaged Worker over HTTPS, WebRTC disabled, two mobile contexts, encrypted WebP creation and swipe reply, chat, restart, Notes and unpair.",
    );
  } finally {
    await browser.close();
  }
}
