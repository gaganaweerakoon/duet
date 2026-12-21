import { expect, test, type Page } from "@playwright/test";
import { button, start, tap } from "./helpers";

async function mic(page: Page) {
  await tap(page, "Attach");
  await tap(page, "Voice");
}
async function round(page: Page) {
  await tap(page, "Voice message");
  await tap(page, "Record");
}
async function mock(page: Page, late = false) {
  await page.evaluate((late) => {
    const state = window as Window & {
      tracks?: MediaStreamTrack[];
      grant?: () => void;
    };
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const ctx = new AudioContext();
      const oscillator = ctx.createOscillator();
      const output = ctx.createMediaStreamDestination();
      oscillator.connect(output);
      oscillator.start();
      const stream = output.stream;
      if (constraints?.video) {
        const canvas = document.createElement("canvas");
        const g = canvas.getContext("2d")!;
        const track = canvas.captureStream(15).getVideoTracks()[0];
        stream.addTrack(track);
        function frame() {
          g.fillRect(0, 0, 100, 100);
          if (track.readyState === "live") requestAnimationFrame(frame);
        }
        frame();
      }
      state.tracks = stream.getTracks();
      if (late)
        await new Promise<void>((resolve) => {
          state.grant = resolve;
        });
      return stream;
    };
  }, late);
}
const states = (page: Page) =>
  page.evaluate(() =>
    (window as Window & { tracks?: MediaStreamTrack[] }).tracks?.map(
      (track) => track.readyState,
    ),
  );

test.beforeEach(async ({ page }) => start(page));

test("denied mic provides playable audio with one sample send", async ({
  page,
}) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await mic(page);
  await tap(page, "Start recording");
  await expect(page.getByRole("alert")).toContainText("Recording unavailable");
  await tap(page, "Try sample");
  const audio = page.getByLabel("Review audio");
  await audio.evaluate((el: HTMLAudioElement) => el.play());
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0);
  await button(page, "Send sample audio").evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(button(page, "Play audio")).toHaveCount(2);
});

test("Back releases a late stream and discard releases a live microphone", async ({
  page,
}) => {
  await mock(page, true);
  await round(page);
  await tap(page, "Start recording");
  await expect.poll(() => states(page)).toEqual(["live", "live"]);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => (window as Window & { grant: () => void }).grant());
  await expect.poll(() => states(page)).toEqual(["ended", "ended"]);
  await mock(page);
  await mic(page);
  await tap(page, "Start recording");
  await tap(page, "Discard");
  await expect.poll(() => states(page)).toEqual(["ended"]);
  await expect(button(page, "Play audio")).toHaveCount(0);
  await tap(page, "Close");
  await expect(button(page, "Play audio")).toHaveCount(1);
});

for (const video of [false, true]) {
  test(
    (video ? "circular video" : "audio") +
      " pauses, resumes, reviews and persists one recording",
    async ({ page }) => {
      await mock(page);
      if (video) await round(page);
      else await mic(page);
      await tap(page, "Start recording");
      await expect(page.getByLabel("Seconds recorded")).not.toHaveAttribute(
        "value",
        "0",
      );
      await tap(page, "Pause");
      await expect(page.getByText("Paused", { exact: true })).toBeVisible();
      await tap(page, "Resume");
      await tap(page, "Finish");
      const player = page.getByLabel(video ? "Review video" : "Review audio");
      await expect(player).toBeVisible();
      await expect
        .poll(() => states(page))
        .toEqual(video ? ["ended", "ended"] : ["ended"]);
      await player.evaluate((el: HTMLMediaElement) => el.play());
      await expect
        .poll(() => player.evaluate((el: HTMLMediaElement) => el.currentTime))
        .toBeGreaterThan(0);
      await button(page, "Send recording").evaluate((b: HTMLButtonElement) => {
        b.click();
        b.click();
      });
      await expect(page.getByRole("dialog")).toHaveCount(0);

      const tile = video
        ? button(page, "Open Video message")
        : button(page, "Play audio");
      await expect(tile).toHaveCount(video ? 1 : 2);
      // Wait for the newly stored blob to resolve in chat before reloading.
      await expect(
        page
          .locator(".message")
          .last()
          .locator(video ? "video" : "audio"),
      ).toHaveAttribute("src", /^blob:/);
      await page.reload();
      await expect(tile).toHaveCount(video ? 1 : 2);
      await tile.last().tap();
      if (video)
        await expect(page.locator(".page video[controls]")).toHaveJSProperty(
          "paused",
          false,
        );
      else await expect(button(page, "Pause audio")).toBeVisible();
    },
  );
}

test("camera denial allows circular sample review without losing the reply or asking again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByText("Remember this beach?", { exact: true }).tap();
  await tap(page, "Reply");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.body.dataset.requests = String(
        Number(document.body.dataset.requests ?? 0) + 1,
      );
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await mic(page);
  await tap(page, "Circular video");
  await expect(page.locator("body")).not.toHaveAttribute("data-requests");
  await tap(page, "Start recording");
  await expect(page.getByRole("alert")).toBeVisible();
  await tap(page, "Try sample");
  const review = page.getByLabel("Review video");
  await review.evaluate((v: HTMLVideoElement) => v.play());
  await expect
    .poll(() => review.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0);
  await tap(page, "Send sample video");
  await expect(page.locator(".message").last().locator(".quote")).toContainText(
    "Remember this beach?",
  );
  await expect(page.locator("body")).toHaveAttribute("data-requests", "1");
});
