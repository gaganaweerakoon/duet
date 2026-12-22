import {
  test,
  expect,
  button,
  click,
  pair,
  files,
  offer,
  accept,
  enter,
  connect,
  sendText,
  closeFiles,
  stopped,
} from "./pair";

test("a blocked send buffer pauses bytes, times out, then recovers with explicit consent", async ({
  page: a,
  other: b,
}) => {
  await a.clock.install();
  await pair(a, b);
  await files(a);
  await files(b);
  await offer(a, "public/images/bay.jpg");
  await a.evaluate(() => {
    Object.defineProperty(window.fileDC, "bufferedAmount", {
      configurable: true,
      value: 96 * 1024,
    });
  });
  await click(b, "Accept file");
  const dialog = a.getByRole("dialog");
  await expect(dialog.getByText("Sending · 0%")).toBeVisible();
  await a.clock.fastForward(26000);
  await expect(dialog.getByText(/Transfer timed out/)).toBeVisible();
  await expect(
    b.getByRole("dialog").getByText(/Transfer timed out/),
  ).toBeVisible();
  expect(await a.evaluate(() => window.binaryFrames)).toBe(0);
  await a.evaluate(() =>
    Reflect.deleteProperty(window.fileDC, "bufferedAmount"),
  );
  await click(a, "Retry");
  await accept(a, b);
});
test("disconnect during an accepted transfer clears the session before pairing with a third context", async ({
  page: a,
  other: b,
  browser,
  baseURL,
}) => {
  await pair(a, b);
  await files(a);
  await files(b);
  await offer(a, {
    name: "earlier.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(5 * 1024 * 1024, 12),
  });
  await click(b, "Accept file");
  await expect(b.getByRole("progressbar")).toBeVisible();
  await b.close();
  await expect(a.getByText("Disconnected")).toBeVisible({ timeout: 40000 });
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await click(a, "Start over");
  const sent = await a.evaluate(() => window.binaryFrames);
  const c = await browser.newPage({ baseURL });
  try {
    await enter(c);
    await connect(a, c);
    await sendText(a, c);
    await files(a);
    await files(c);
    for (const p of [a, c]) {
      await expect(p.getByText("earlier.bin")).toHaveCount(0);
      await expect(button(p, "Choose file")).toBeVisible();
    }
    expect(await a.evaluate(() => window.binaryFrames)).toBe(sent);
    await offer(c, "public/images/bay.jpg");
    await accept(c, a);
  } finally {
    await c.close();
  }
});
test("receiver skips an oversized raster preview even if metadata says it is a small PNG", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await files(b);
  await a.evaluate(async () => {
    const data = new Uint8Array(30);
    data.set([0x89, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
    const size = new DataView(data.buffer);
    size.setUint32(16, 65535);
    size.setUint32(20, 65535);
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
      (n) => n.toString(16).padStart(2, "0"),
    ).join("");
    const key = { v: 1, id: crypto.randomUUID(), attempt: 1 };
    const dc = window.fileDC;
    dc.addEventListener("message", function accepted(e) {
      if (typeof e.data !== "string" || JSON.parse(e.data).type !== "accept")
        return;
      dc.removeEventListener("message", accepted);
      const frame = new Uint8Array(41 + data.length);
      frame.set(new TextEncoder().encode(key.id));
      frame[36] = 1;
      frame.set(data, 41);
      dc.send(frame.buffer);
      dc.send(JSON.stringify({ ...key, type: "finish" }));
    });
    dc.send(
      JSON.stringify({
        ...key,
        type: "offer",
        name: "large.png",
        mime: "image/png",
        size: data.byteLength,
        kind: "photo",
        hash,
      }),
    );
  });
  await click(b, "Accept file");
  const d = b.getByRole("dialog");
  await expect(d.getByText(/Preview unavailable/)).toBeVisible();
  await expect(d.locator("img")).toHaveCount(0);
  await expect(d.getByRole("link", { name: "Download file" })).toBeVisible();
});
test("unsupported sender statistics and rejected controls leave the call usable", async ({
  page: a,
  other: b,
}) => {
  await pair(a, b);
  await a.evaluate(() => {
    RTCRtpSender.prototype.getStats = () =>
      Promise.reject(new DOMException("Unavailable", "NotSupportedError"));
  });
  await b.evaluate(() => {
    RTCRtpSender.prototype.setParameters = () =>
      Promise.reject(new DOMException("Unavailable", "NotSupportedError"));
  });
  await click(a, "Start live video call");
  await click(b, "Answer");
  await expect(button(a, "Live files")).toContainText(
    "Sender stats unavailable",
  );
  await files(b);
  await expect(
    b.getByRole("dialog").getByText(/kb\/s · Browser controlled/),
  ).toBeVisible({ timeout: 12000 });
  await closeFiles(b);
  for (const p of [a, b])
    await expect
      .poll(() =>
        p
          .getByLabel("Partner stream")
          .evaluate((e: HTMLVideoElement) => e.videoWidth),
      )
      .toBeGreaterThan(0);
  await sendText(a, b);
  await click(b, "End call");
  await stopped(a);
  await stopped(b);
});
