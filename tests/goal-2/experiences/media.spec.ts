import { test, expect, type Page } from "@playwright/test";
import {
  button,
  open,
  pair,
  sheet,
  tap,
  back,
  repeat,
  synced,
} from "./helpers";

const paper = (p: Page) => p.getByLabel("Shared canvas", { exact: true });
test("two canvas sizes, live preview, lost final packet, own undo and clear during a stroke", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({
    baseURL,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 320, height: 640 },
  });
  try {
    await pair(a, b);
    for (const p of [a, b]) await tap(p, /Draw together/);
    await tap(a, "Rose ink");
    const rect = (await paper(a).boundingBox())!;
    expect(rect.width).toBeGreaterThan((await paper(b).boundingBox())!.width);
    const client = await a.context().newCDPSession(a);
    await a.evaluate(() => (window.drop = "op"));
    for (let i = 1; i <= 8; i++) {
      await client.send("Input.dispatchTouchEvent", {
        type: i === 1 ? "touchStart" : "touchMove",
        touchPoints: [
          { x: rect.x + (rect.width * i) / 10, y: rect.y + rect.height * 0.6 },
        ],
      });
    }
    await expect(
      paper(b).locator('[data-author="partner preview"]'),
    ).toHaveCount(1);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await client.detach();
    const mine = paper(a).locator('[data-author="you"]');
    const theirs = paper(b).locator('[data-author="partner"]');
    await expect(theirs).toHaveCount(1);
    await expect(theirs).toHaveAttribute("d", (await mine.getAttribute("d"))!);
    await expect(theirs).toHaveAttribute("stroke", "#C73872");
    const xy = (await theirs.getAttribute("d"))!
      .split(" ")
      .slice(-2)
      .map(Number);
    expect(xy[0]).toBeCloseTo(800, -1);
    expect(xy[1]).toBeCloseTo(600, -1);
    await expect(button(b, "Undo my stroke")).toBeDisabled();
    await repeat(a, "stroke");
    await tap(a, "Close activities");
    await paper(b).tap();
    await synced(b);
    await open(a);
    await tap(a, /Draw together/);
    await expect(paper(a).locator("path")).toHaveCount(2);
    await tap(a, "Undo my stroke");
    await expect(theirs).toHaveCount(0);
    await expect(paper(b).locator('[data-author="you"]')).toHaveCount(1);
    await tap(b, "Clear shared canvas");
    await tap(b, "Cancel");
    await a.mouse.move(rect.x + 30, rect.y + 35);
    await a.mouse.down();
    await expect(
      paper(b).locator('[data-author="partner preview"]'),
    ).toHaveCount(1);
    await tap(b, "Clear shared canvas");
    await tap(b, "Clear for both");
    await expect(paper(a).locator("path")).toHaveCount(0);
    await a.mouse.up();
    await paper(a).tap();
    await synced(a);
    await expect(paper(b).locator("path")).toHaveCount(1);
  } finally {
    await b.close();
  }
});

const audio = (p: Page) => p.getByLabel("Activity audio");
const position = (p: Page) =>
  audio(p).evaluate((el: HTMLAudioElement) => el.currentTime);
async function aligned(a: Page, b: Page) {
  await expect
    .poll(async () => Math.abs((await position(a)) - (await position(b))))
    .toBeLessThan(0.5);
}
test("late join, seek, drift repair, partner pause and audio teardown", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await pair(a, b);
    await tap(a, /Listen together/);
    await tap(a, "Next track");
    await tap(a, "Play");
    await expect.poll(() => position(a)).toBeGreaterThan(0.3);
    await a.getByRole("slider", { name: "Song position" }).tap();
    await expect.poll(() => position(a)).toBeGreaterThan(12);
    await tap(b, /Listen together/);
    await expect(button(b, "Join playback")).toBeVisible();
    await expect(audio(b)).toHaveAttribute("src", "/sunday.mp3");
    await expect(audio(b)).toHaveJSProperty("paused", true);
    await tap(b, "Join playback");
    await expect(audio(b)).toHaveJSProperty("paused", false);
    await aligned(a, b);
    await audio(b).evaluate((el: HTMLAudioElement) => (el.currentTime = 1));
    await aligned(a, b);
    await tap(b, "Pause");
    await expect(audio(a)).toHaveJSProperty("paused", true);
    await aligned(a, b);
    await tap(b, "Previous track");
    await expect(audio(a)).toHaveAttribute("src", "/saltwater.mp3");
    await tap(b, "Play");
    await expect(audio(a)).toHaveJSProperty("paused", false);
    await b.getByRole("slider", { name: "Song position" }).tap();
    await expect.poll(() => position(a)).toBeGreaterThan(15);
    await aligned(a, b);
    const playing = await audio(b).elementHandle();
    await back(b);
    await expect(audio(a)).toHaveJSProperty("paused", true);
    expect(
      await playing!.evaluate(
        (el: HTMLAudioElement) => el.paused && !el.hasAttribute("src"),
      ),
    ).toBe(true);
    await tap(a, "Play");
    await expect(audio(a)).toHaveJSProperty("paused", false);
    const leader = await audio(a).elementHandle();
    await tap(b, "Close activities");
    await tap(b, "Leave live chat");
    await expect(a.getByText("Disconnected", { exact: true })).toBeVisible();
    expect(
      await leader!.evaluate(
        (el: HTMLAudioElement) => el.paused && !el.hasAttribute("src"),
      ),
    ).toBe(true);
    await expect
      .poll(() => a.evaluate(() => window.activity.readyState))
      .toBe("closed");
  } finally {
    await b.close();
  }
});

test("blocked play is reported locally, never announces a start, and can be retried", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await pair(a, b);
    for (const p of [a, b]) await tap(p, /Listen together/);
    await audio(a).evaluate((el: HTMLAudioElement) => {
      const play = el.play.bind(el);
      el.play = () => {
        el.play = play;
        return Promise.reject(new DOMException("Blocked", "NotAllowedError"));
      };
    });
    await tap(a, "Play");
    await expect(sheet(a).getByRole("alert")).toContainText(
      "Playback unavailable",
    );
    await expect(sheet(b).getByText("Session paused")).toBeVisible();
    expect(
      await a.evaluate(() =>
        window.usFrames.some((f) => JSON.parse(f).action?.kind === "music"),
      ),
    ).toBe(false);
    await tap(a, "Play");
    await expect(button(b, "Join playback")).toBeVisible();
  } finally {
    await b.close();
  }
});
