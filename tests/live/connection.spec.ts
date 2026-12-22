import { test, expect, type Page } from "@playwright/test";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function enter(p: Page) {
  await p.goto("/");
  await btn(p, "Live chat").click();
}
test("a malformed connection code is rejected without losing the sample chat", async ({
  page,
}) => {
  await enter(page);
  await btn(page, "Join with code").click();
  await page.getByLabel("Invite code").fill("not a duet code");
  await btn(page, "Create answer").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await btn(page, "Leave live chat").click();
  await expect(btn(page, "Live chat")).toBeVisible();
});
test("two isolated devices exchange messages and media over a real peer connection", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({
    baseURL,
    viewport: { width: 360, height: 760 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    for (const p of [a, b]) {
      await p.addInitScript(() => {
        window.RTCPeerConnection = class extends RTCPeerConnection {
          constructor(config?: RTCConfiguration) {
            super(config);
            Object.assign(window, { testPeer: this });
          }
        };
      });
      await enter(p);
      await p.evaluate(() => {
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const ctx = new AudioContext();
          const osc = ctx.createOscillator(),
            output = ctx.createMediaStreamDestination();
          osc.connect(output);
          osc.start();
          const stream = output.stream;
          if (constraints?.video) {
            const canvas = document.createElement("canvas");
            const c = canvas.getContext("2d")!;
            const t = canvas.captureStream(10).getVideoTracks()[0];
            stream.addTrack(t);
            const interval = setInterval(() => {
              if (t.readyState === "ended") clearInterval(interval);
              c.fillStyle = Math.random() > 0.5 ? "green" : "blue";
              c.fillRect(0, 0, 100, 100);
            }, 100);
          }
          Object.assign(window, { lastStream: stream });
          return stream;
        };
      });
    }
    await btn(a, "Create invite").click();
    await btn(b, "Join with code").click();
    await b
      .getByLabel("Invite code")
      .fill(await a.getByLabel("Your code").inputValue());
    await btn(b, "Create answer").click();
    await a
      .getByLabel("Answer code")
      .fill(await b.getByLabel("Your code").inputValue());
    await btn(a, "Connect").click();
    for (const p of [a, b])
      await expect(p.getByText("Connected · Direct")).toBeVisible({
        timeout: 20000,
      });
    for (const [from, to, msg] of [
      [a, b, "One ☀️"],
      [b, a, "Two 🌙"],
    ] as const) {
      await from.getByLabel("Live message", { exact: true }).fill(msg);
      await expect(to.getByText("Typing…")).toBeVisible();
      await btn(from, "Send live message").click();
      await expect(to.getByRole("log").getByText(msg)).toHaveCount(1);
      await expect(from.getByRole("log").getByText(/Delivered/)).toBeVisible();
    }
    await b.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await a.getByLabel("Live message", { exact: true }).fill("/kiss");
    await btn(a, "Send live message").click();
    await expect(a.locator(".gesture.kiss")).toBeVisible();
    await expect(b.locator(".gesture")).toHaveCount(0);
    await b.evaluate(() => {
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(b.locator(".gesture.kiss")).toBeVisible();
    for (const p of [a, b])
      await expect(p.getByRole("log")).not.toContainText("/kiss");
    await btn(a, "Start live video call").click();
    await expect(btn(b, "Answer")).toBeVisible();
    expect(await b.evaluate(() => "lastStream" in window)).toBe(false);
    expect(
      await a.evaluate(() =>
        ((window as any).testPeer as RTCPeerConnection)
          .getSenders()
          .every((sender) => !sender.track),
      ),
    ).toBe(true);
    await btn(b, "Answer").click();
    for (const p of [a, b]) {
      const player = p.getByLabel("Partner stream");
      await expect
        .poll(() => player.evaluate((el: HTMLVideoElement) => el.videoWidth), {
          timeout: 15000,
        })
        .toBeGreaterThan(0);
      await expect
        .poll(() =>
          player.evaluate((el: HTMLVideoElement) =>
            (el.srcObject as MediaStream)
              .getAudioTracks()
              .some((t) => !t.muted),
          ),
        )
        .toBe(true);
      await btn(p, "Mute").click();
      await btn(p, "Camera off").click();
    }
    await btn(a, "End call").click();
    for (const p of [a, b])
      await expect
        .poll(() =>
          p.evaluate(() =>
            (window as any).lastStream
              .getTracks()
              .every((t: MediaStreamTrack) => t.readyState === "ended"),
          ),
        )
        .toBe(true);
    await btn(b, "Start live voice call").click();
    await btn(a, "Answer").click();
    await expect(btn(b, "Mute")).toBeVisible();
    await btn(b, "Leave live chat").click();
    await expect(a.getByText("Disconnected")).toBeVisible({ timeout: 15000 });
  } finally {
    await b.close();
  }
});

test("a browser with no local ICE candidates offers a recovery path", async ({
  page,
}) => {
  await enter(page);
  await page.evaluate(() => {
    window.RTCPeerConnection = class extends RTCPeerConnection {
      override get localDescription() {
        return null;
      }
    };
  });
  await btn(page, "Create invite").click();
  await expect(page.getByRole("alert")).toContainText("No direct Wi-Fi route");
  await expect(btn(page, "Join with code")).toBeEnabled();
});
