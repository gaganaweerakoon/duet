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
    // Use a second independently generated WebP in the reverse direction.
    await tap(a, "Stickers");
    await a.getByLabel("Sticker source").setInputFiles("public/images/bay.jpg");
    await a.getByLabel("Sticker text").fill("Until then!");
    await a.getByRole("link", { name: "Export WebP" }).waitFor();
    await tap(a, "Save sticker");
    await tap(a, /Send sticker Custom/);
    const stickers = (p) => p.getByRole("log").getByAltText("Sticker");
    await expect(stickers(b)).toHaveCount(2, { timeout: 18000 });
    await stickers(b)
      .last()
      .evaluate((image) => image.decode());
    await Promise.all([a.reload(), b.reload()]);
    await tap(a, "Chat with Robin");
    await tap(b, "Chat with Rowan");
    for (const p of [a, b]) {
      await expect(stickers(p)).toHaveCount(2, { timeout: 18000 });
      await stickers(p).evaluateAll((images) =>
        Promise.all(images.map((im) => im.decode())),
      );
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
      "PASS packaged Worker over HTTPS, WebRTC disabled, two mobile contexts, bidirectional encrypted WebP exchange and swipe reply, chat, restart, Notes and unpair.",
    );
  } finally {
    await browser.close();
  }
}

// The media source is Chromium's deterministic camera/mic. No signaling,
// device authentication, browser codecs or RTCPeerConnections are replaced.
export async function checkCall(url) {
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  const button = (p, name) => p.getByRole("button", { name, exact: true });
  const tap = (p, name) => button(p, name).tap();
  const ice = new Set();
  try {
    const [a, b] = await Promise.all(
      [360, 412].map(async (width) => {
        const p = await browser.newPage({
          viewport: { width, height: 800 },
          hasTouch: true,
          isMobile: true,
          ignoreHTTPSErrors: true,
        });
        p.setDefaultTimeout(25000);
        p.on("response", (res) => {
          if (res.url().endsWith("/api/v3/ice") && res.ok()) ice.add(p);
        });
        await p.goto(url);
        return p;
      }),
    );
    await a.getByLabel("Your name").fill("Sky");
    await tap(a, "Create invitation");
    const code = await a.getByLabel("Invitation code").inputValue();
    await b.goto(url + "#invite=" + encodeURIComponent(code));
    await b.getByLabel("Your name").fill("Forest");
    await tap(b, "Confirm and join");
    for (const p of [a, b]) await p.locator(".d-safety strong").waitFor();
    const match = await a.locator(".d-safety strong").textContent();
    assert(
      match && match === (await b.locator(".d-safety strong").textContent()),
    );
    for (const p of [a, b]) await tap(p, "The codes match");
    await tap(a, "Chat with Forest");
    await tap(b, "Chat with Sky");
    await tap(a, "Start video call");
    await tap(b, "Answer");
    for (const p of [a, b]) {
      await expect
        .poll(
          () =>
            p
              .getByLabel("Partner stream")
              .evaluate(
                (el) =>
                  el.videoWidth > 0 &&
                  el.srcObject?.getAudioTracks().some((t) => !t.muted),
              ),
          { timeout: 25000 },
        )
        .toBe(true);
      await p.evaluate(() => {
        window.testTracks = document
          .querySelector('video[aria-label="Self view"]')
          .srcObject.getTracks();
      });
    }
    assert.equal(ice.size, 2);
    await tap(a, "Minimize call");
    await tap(a, "Back");
    await tap(a, "Us");
    await tap(a, "Return to call");
    await tap(b, "End call");
    for (const p of [a, b])
      await expect
        .poll(
          () =>
            p.evaluate(
              () =>
                window.testTracks.length === 2 &&
                window.testTracks.every((t) => t.readyState === "ended"),
            ),
          { timeout: 16000 },
        )
        .toBe(true);
    await a.reload();
    await tap(a, "Settings");
    await tap(a, "End pairing");
    await tap(a, "End pairing for both");
    for (const p of [a, b]) await p.getByLabel("Your name").waitFor();
    console.log(
      "PASS packaged Worker call signaling, two authenticated ICE lookups, decoded audio and video, navigation and capture release.",
    );
  } finally {
    await browser.close();
  }
}
