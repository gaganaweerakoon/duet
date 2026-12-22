import {
  test,
  expect,
  button,
  click,
  pair,
  files,
  closeFiles,
  offer,
  sendText,
  stopped,
} from "./pair";
import type { Page } from "@playwright/test";

async function video(p: Page) {
  await expect
    .poll(
      () =>
        p.getByLabel("Partner stream").evaluate((e: HTMLVideoElement) => {
          const stream = e.srcObject as MediaStream;
          return (
            e.videoWidth > 0 &&
            stream
              .getAudioTracks()
              .some((t) => !t.muted && t.readyState === "live")
          );
        }),
      { timeout: 15000 },
    )
    .toBe(true);
  await expect(button(p, "Live files")).toContainText(
    /\d+ × \d+ · [1-9]\d* kb\/s/,
    { timeout: 15000 },
  );
  const settings = await p.evaluate(() =>
    window.pcTest.getSenders().map((s) => ({
      kind: s.track?.kind,
      cap: s.getParameters().encodings[0]?.maxBitrate,
      original: window.captures.at(-1)?.getTracks().includes(s.track!),
    })),
  );
  expect(settings.find((s) => s.kind === "video")?.cap).toBeGreaterThan(0);
  expect(settings.find((s) => s.kind === "audio")?.cap).toBeUndefined();
  expect(settings.every((s) => s.original)).toBe(true);
}
test("preserve consent, send video and text both ways during throttled file transfer, restart and leave", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(b);
  await click(a, "Start live video call");
  await expect(button(b, "Answer")).toBeVisible();
  await expect(b.getByRole("dialog")).toHaveCount(0);
  expect(await b.evaluate(() => window.captures.length)).toBe(0);
  expect(
    await a.evaluate(() => window.pcTest.getSenders().every((s) => !s.track)),
  ).toBe(true);
  await click(b, "Answer");
  await Promise.all([video(a), video(b)]);
  console.log(
    "Observed outbound RTP",
    await button(a, "Live files").textContent(),
    await button(b, "Live files").textContent(),
  );
  await Promise.all([files(a), files(b)]);
  await expect(button(a, "Record voice")).toHaveCount(0);
  await offer(a, {
    name: "fixture.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(3 * 1024 * 1024, 37),
  });
  await click(b, "Accept file");
  await expect(b.getByRole("progressbar")).toBeVisible();
  await Promise.all([closeFiles(a), closeFiles(b)]);
  await Promise.all([sendText(a, b, "From A"), sendText(b, a, "From B")]);
  await expect(button(b, "Live files")).toContainText(/Receiving/);
  await Promise.all([video(a), video(b)]);
  expect(await a.evaluate(() => window.maxBuffered)).toBeLessThanOrEqual(
    12288 + 41,
  );
  await click(a, "Camera off");
  await expect(button(a, "Live files")).toContainText("Camera off");
  await click(a, "Camera on");
  await click(a, "End call");
  for (const p of [a, b]) await stopped(p);
  await expect(button(b, "Live files")).toContainText("Received and verified", {
    timeout: 15000,
  });
  await expect(button(a, "Live files")).toContainText(
    "Partner verified receipt",
  );
  await click(b, "Start live voice call");
  await click(a, "Answer");
  for (const p of [a, b]) {
    await expect(button(p, "Mute")).toBeVisible();
    expect(
      await p.evaluate(() =>
        window.pcTest
          .getSenders()
          .filter((s) => s.track)
          .map((s) => s.track!.kind),
      ),
    ).toEqual(["audio"]);
  }
  await files(a);
  await click(b, "Leave live chat");
  await expect(a.getByText("Disconnected")).toBeVisible({ timeout: 15000 });
  for (const p of [a, b]) {
    await stopped(p);
    await expect
      .poll(() => p.evaluate(() => window.fileDC.readyState))
      .toBe("closed");
    await expect(p.getByRole("dialog")).toHaveCount(0);
  }
});
test("dismissed prompts cannot publish into a new call, even on a late permission grant", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await a.evaluate(() => {
    window.delay = true;
  });
  await click(a, "Start live video call");
  await expect.poll(() => a.evaluate(() => !!window.grant)).toBe(true);
  await click(a, "End call");
  await a.evaluate(() => {
    window.delay = false;
  });
  await click(b, "Start live voice call");
  await click(a, "Answer");
  await expect(button(b, "Mute")).toBeVisible();
  await a.evaluate(() => window.grant!());
  await expect
    .poll(() =>
      a.evaluate(() =>
        window.captures[0].getTracks().every((t) => t.readyState === "ended"),
      ),
    )
    .toBe(true);
  expect(
    await a.evaluate(() =>
      window.pcTest
        .getSenders()
        .some((s) => s.track === window.captures[1].getAudioTracks()[0]),
    ),
  ).toBe(true);
  await click(b, "End call");
  await stopped(a);
  await stopped(b);
  await b.evaluate(() => {
    window.delay = true;
  });
  await click(a, "Start live video call");
  await click(b, "Answer");
  await expect.poll(() => b.evaluate(() => !!window.grant)).toBe(true);
  await click(a, "End call");
  await expect(button(b, "Start live video call")).toBeVisible();
  await b.evaluate(() => window.grant!());
  await stopped(a);
  await stopped(b);
});
test("denied call, decline and interrupted camera clean up both sides before a video restart", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await b.evaluate(() => {
    window.deny = true;
  });
  await click(a, "Start live video call");
  await click(b, "Answer");
  await expect(b.getByText(/Call unavailable/)).toBeVisible();
  await stopped(a);
  await stopped(b);
  await b.evaluate(() => {
    window.deny = false;
  });
  await click(a, "Start live video call");
  await click(b, "Decline");
  await stopped(a);
  await stopped(b);
  await click(b, "Start live video call");
  await click(a, "Answer");
  await Promise.all([video(a), video(b)]);
  await b.evaluate(() => {
    const track = window.captures.at(-1)!.getVideoTracks()[0];
    track.stop();
    track.dispatchEvent(new Event("ended"));
  });
  await stopped(a);
  await stopped(b);
  await click(a, "Start live video call");
  await click(b, "Answer");
  await Promise.all([video(a), video(b)]);
  await click(a, "End call");
  await stopped(a);
  await stopped(b);
});

test("injected CPU pressure reduces actual transmitted dimensions while preserving audio", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  // Only inject the pressure signal. The encoder, measurements, network
  // and remote decoder remain the browser's real media pipeline.
  await a.evaluate(() => {
    const get = RTCRtpSender.prototype.getStats;
    RTCRtpSender.prototype.getStats = async function () {
      // RTCStatsReport can return a fresh dictionary per iteration.
      const reports = new Map(await get.call(this));
      reports.forEach((r) => {
        if (r.type === "outbound-rtp" && r.kind === "video")
          r.qualityLimitationReason = "cpu";
      });
      return reports;
    };
  });
  await click(a, "Start live video call");
  await click(b, "Answer");
  await expect(button(b, "Mute")).toBeVisible();
  await expect
    .poll(
      () =>
        a.evaluate(
          () =>
            window.pcTest
              .getSenders()
              .find((s) => s.track?.kind === "video")
              ?.getParameters().encodings[0]?.scaleResolutionDownBy ?? 1,
        ),
      { timeout: 18000 },
    )
    .toBeGreaterThan(1);
  await expect
    .poll(
      () =>
        b.getByLabel("Partner stream").evaluate((e: HTMLVideoElement) => {
          return (
            e.videoWidth > 0 &&
            e.videoWidth < 480 &&
            (e.srcObject as MediaStream)
              .getAudioTracks()
              .some((t) => t.readyState === "live" && !t.muted)
          );
        }),
      { timeout: 15000 },
    )
    .toBe(true);
  expect(
    await a.evaluate(
      () =>
        window.pcTest
          .getSenders()
          .find((s) => s.track?.kind === "audio")
          ?.getParameters().encodings[0].maxBitrate,
    ),
  ).toBeUndefined();
  console.log(
    "Received video width under injected CPU pressure",
    await b
      .getByLabel("Partner stream")
      .evaluate((el: HTMLVideoElement) => el.videoWidth),
  );
  await click(b, "End call");
  await stopped(a);
  await stopped(b);
});
