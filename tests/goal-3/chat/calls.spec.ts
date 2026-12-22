import { test, expect, click, btn, pair, send, log } from "./pair";
import { devices, released } from "./devices";
import type { Page } from "@playwright/test";
async function media(p: Page) {
  const player = p.getByLabel("Partner stream");
  await expect
    .poll(
      () =>
        player.evaluate(
          (el: HTMLVideoElement) =>
            el.videoWidth > 0 &&
            (el.srcObject as MediaStream)
              .getAudioTracks()
              .some((t) => !t.muted && t.readyState === "live"),
        ),
      { timeout: 22000 },
    )
    .toBe(true);
  await expect(player).toHaveCSS("transform", "none");
  await expect(p.getByText(/× .*kb\/s/)).toBeVisible({ timeout: 12000 });
}
test("signaling via Pair, consent, real media through navigation, camera swap, hangup and unpair", async ({
  page: a,
  other: b,
  origin,
}) => {
  test.setTimeout(130000);
  for (const p of [a, b]) await devices(p);
  await pair(a, b, origin, true);
  await click(b, "Stickers");
  await click(a, "Start video call");
  await expect(btn(b, "Answer")).toBeVisible({ timeout: 18000 });
  expect(await b.evaluate(() => window.captures.length)).toBe(0);
  expect(
    await a.evaluate(() => window.rtc[0].getSenders().every((s) => !s.track)),
  ).toBe(true);
  await click(b, "Answer");
  await Promise.all([media(a), media(b)]);
  await expect(a.getByText(/No TURN configured/)).toBeVisible();
  if (process.env.DUET_EVIDENCE)
    await a.screenshot({ path: process.env.DUET_EVIDENCE + "/call.png" });
  await click(a, "Mute");
  expect(
    await a.evaluate(() => window.captures[0].getAudioTracks()[0].enabled),
  ).toBe(false);
  await click(a, "Unmute");
  await click(a, "Camera off");
  await expect(btn(a, "Switch camera")).toBeDisabled();
  await click(a, "Camera on");
  await click(a, "Switch camera");
  await expect
    .poll(() =>
      a.evaluate(() => window.captures[0].getVideoTracks()[0].readyState),
    )
    .toBe("ended");
  await media(b);
  await a.evaluate(() => {
    const acquire = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = (options) => {
      if (
        window.captures.some((stream) =>
          stream.getVideoTracks().some((t) => t.readyState === "live"),
        )
      )
        return Promise.reject(
          new DOMException("Exclusive camera", "NotReadableError"),
        );
      return acquire(options);
    };
  });
  await click(a, "Switch camera");
  await expect.poll(() => a.evaluate(() => window.captures.length)).toBe(3);
  expect(
    await a.evaluate(() => window.captures[0].getAudioTracks()[0].readyState),
  ).toBe("live");
  await media(b);
  await click(a, "Minimize call");
  await click(a, "Hide chat");
  await expect(btn(a, "Return to call")).toBeVisible();
  await click(a, "Open chat");
  await send(a, "Still here");
  await expect(log(b)).toContainText("Still here", { timeout: 12000 });
  await click(a, "Return to call");
  await media(a);
  await click(b, "End call");
  await released(a);
  await released(b);
  await expect
    .poll(
      () =>
        b.evaluate(
          () =>
            window.transport.events.filter((e) => e.kind === "callLog").length,
        ),
      { timeout: 15000 },
    )
    .toBe(1);
  await click(b, "Start voice call");
  await click(a, "Answer");
  await expect(btn(b, "Mute")).toBeVisible({ timeout: 23000 });
  await a.evaluate(() => window.transport.unpair());
  await released(a);
  await released(b);
  await expect
    .poll(() => b.evaluate(() => window.transport.status), { timeout: 20000 })
    .toBe("new");
});
test("denial, late permission, decline, timeout and crossed calls do not leak media", async ({
  page: a,
  other: b,
  origin,
}) => {
  test.setTimeout(150000);
  for (const p of [a, b]) await devices(p);
  await pair(a, b, origin, true);
  await a.evaluate(() => {
    window.deny = true;
  });
  await click(a, "Start video call");
  await expect(a.getByText(/Allow microphone/)).toBeVisible();
  await a.evaluate(() => {
    window.deny = false;
    window.delay = true;
  });
  await click(a, "Start video call");
  await expect.poll(() => a.evaluate(() => !!window.grant)).toBe(true);
  await click(a, "End call");
  await a.evaluate(() => {
    window.grant!();
    window.delay = false;
  });
  await released(a);
  await click(a, "Start voice call");
  await click(b, "Decline");
  await expect(a.getByText("Call declined")).toBeVisible({ timeout: 15000 });
  await released(a);
  await released(b);
  await click(a, "Start video call");
  await expect(btn(b, "Answer")).toBeVisible({ timeout: 18000 });
  await expect(a.getByText("Call timed out")).toBeVisible({ timeout: 45000 });
  await released(a);
  await released(b);
  await expect(btn(b, "Start voice call")).toBeVisible({ timeout: 12000 });
  await Promise.all([
    click(a, "Start voice call"),
    click(b, "Start voice call"),
  ]);
  for (const p of [a, b])
    await expect(btn(p, "Start voice call")).toBeVisible({ timeout: 28000 });
  await released(a);
  await released(b);
});
