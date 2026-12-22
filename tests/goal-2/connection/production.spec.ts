import { spawn } from "node:child_process";
import { once } from "node:events";
import { test, expect, type Page } from "@playwright/test";

import { tap, enter, device, create, paste, connected, send } from "./devices";

// Browser-generated camera and microphone, real transport and media playback.
test.use({
  launchOptions: {
    executablePath: process.env.DUET_CHROME,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

test("messages and calls work with signaling shut down after pairing", async ({
  browser,
}) => {
  const service = spawn(process.execPath, ["server/start.mjs"], {
    env: { ...process.env, DUET_PORT: "0", DUET_ORIGIN: "" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exited = once(service, "exit");
  const pages: Page[] = [];
  try {
    const [line] = await Promise.race([once(service.stdout, "data"), exited]);
    const port = String(line).match(/loopback port (\d+)/)?.[1];
    if (!port) throw Error("Loopback server failed to start");
    const origin = "http://127.0.0.1:" + port;
    const health = await fetch(origin + "/api/pair/health");
    expect(await health.json()).toEqual({ ok: true });
    expect((await fetch(origin + "/package.json")).status).toBe(404);
    const actions: string[] = [];
    const shapes: Record<string, string> = {
      create: "offer",
      join: "invite",
      answer: "answer,joiner",
      poll: "creator",
      cancel: "capability",
    };
    let invalid = 0;
    for (let i = 0; i < 2; i++) {
      const p = await device(browser, origin);
      pages.push(p);
      await p.context().grantPermissions(["camera", "microphone"], { origin });
      p.on("request", (request) => {
        if (!request.url().includes("/api/pair/")) return;
        const action = request.url().slice((origin + "/api/pair/").length);
        const body = request.postDataJSON();
        if (
          request.method() !== "POST" ||
          !Object.hasOwn(shapes, action) ||
          !body ||
          Object.keys(body).sort().join(",") !== shapes[action] ||
          (body.offer && !body.offer.startsWith("Duet1.offer.")) ||
          (body.answer && !body.answer.startsWith("Duet1.answer."))
        )
          invalid++;
        else actions.push(action);
      });
      await enter(p);
    }
    const [a, b] = pages;
    await paste(b, await create(a));
    await tap(b, "Join");
    await connected(a, b);
    service.kill("SIGTERM");
    expect((await exited)[0]).toBe(0);
    expect(actions).toEqual(
      expect.arrayContaining(["create", "join", "answer", "poll"]),
    );
    const initial = actions.length;
    await send(a, b, "Morning");
    await send(b, a, "Hello");
    await tap(a, "Start live video call");
    await tap(b, "Answer");
    for (const p of pages) {
      const player = p.getByLabel("Partner stream");
      await expect
        .poll(
          () =>
            player.evaluate(
              (el: HTMLVideoElement) =>
                el.videoWidth > 0 &&
                (el.srcObject as MediaStream)
                  .getAudioTracks()
                  .some((t) => !t.muted),
            ),
          { timeout: 15000 },
        )
        .toBe(true);
    }
    await tap(a, "End call");
    await tap(b, "Start live voice call");
    await tap(a, "Answer");
    for (const p of pages) {
      await expect
        .poll(
          () =>
            p
              .getByLabel("Partner stream")
              .evaluate((el: HTMLVideoElement) =>
                (el.srcObject as MediaStream)
                  .getAudioTracks()
                  .some((t) => !t.muted),
              ),
          { timeout: 15000 },
        )
        .toBe(true);
    }
    await tap(b, "End call");
    await tap(b, "Leave live chat");
    await expect(a.getByText("Disconnected")).toBeVisible({ timeout: 15000 });
    expect(actions).toHaveLength(initial);
    expect(invalid).toBe(0);
  } finally {
    if (!service.killed) service.kill("SIGTERM");
    await Promise.all(pages.map((p) => p.close()));
  }
});
