import { test as base, expect, type Page } from "@playwright/test";
export { expect };

export const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
export const click = (p: Page, name: string) => button(p, name).click();
export const files = (p: Page) => click(p, "Live files");
export const closeFiles = async (p: Page) => {
  await click(p, "Close files");
  await expect(p.getByRole("dialog")).toHaveCount(0);
};
export const test = base.extend<{ other: Page }>({
  other: async ({ browser, baseURL }, use) => {
    const p = await browser.newPage({
      baseURL,
      viewport: { width: 360, height: 760 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      await use(p);
    } finally {
      await p.close();
    }
  },
});
declare global {
  interface Window {
    pcTest: RTCPeerConnection;
    fileDC: RTCDataChannel;
    binaryFrames: number;
    largest: number;
    maxBuffered: number;
    mode?: "corrupt" | "dropReceipt" | "duplicate";
    captures: MediaStream[];
    grant?: () => void;
    deny?: boolean;
    delay?: boolean;
  }
}

export async function enter(p: Page, legacy = false) {
  p.setDefaultTimeout(15000);
  await p.addInitScript((legacy) => {
    window.captures = [];
    window.binaryFrames = window.largest = window.maxBuffered = 0;
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config?: RTCConfiguration) {
        super(config);
        window.pcTest = this;
      }
      override createDataChannel(
        label: string,
        options: RTCDataChannelInit = {},
      ) {
        if (legacy && options.id === 4) throw new Error("No extension");
        const channel = super.createDataChannel(label, options);
        if (options.id === 4) {
          window.fileDC = channel;
          const send = channel.send.bind(channel);
          channel.send = ((data: string | ArrayBuffer) => {
            if (typeof data === "string") {
              const m = window.mode ? JSON.parse(data) : {};
              if (window.mode === "dropReceipt" && m.type === "verified")
                return;
              if (window.mode === "duplicate" && m.type === "offer") send(data);
              send(data);
              return;
            }
            window.binaryFrames++;
            window.largest = Math.max(window.largest, data.byteLength);
            if (window.mode === "corrupt" && window.binaryFrames === 1)
              new Uint8Array(data)[data.byteLength - 1] ^= 1;
            send(data);
            window.maxBuffered = Math.max(
              window.maxBuffered,
              channel.bufferedAmount,
            );
          }) as RTCDataChannel["send"];
        }
        return channel;
      }
    };
  }, legacy);
  await p.goto("/");
  await click(p, "Menu");
  await click(p, "Live chat");
  // Generate test input, keeping the browser's MediaRecorder, RTP and SCTP real.
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (window.deny) throw new DOMException("Denied", "NotAllowedError");
      const ctx = new AudioContext();
      const osc = ctx.createOscillator(),
        sink = ctx.createMediaStreamDestination();
      osc.connect(sink);
      osc.start();
      const stream = sink.stream;
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 320;
      const c = canvas.getContext("2d")!;
      if (constraints?.video)
        stream.addTrack(canvas.captureStream(15).getVideoTracks()[0]);
      let frame = 0;
      const loop = setInterval(() => {
        if (stream.getTracks().every((t) => t.readyState === "ended")) {
          clearInterval(loop);
          osc.stop();
          void ctx.close();
          return;
        }
        c.fillStyle = "green";
        c.fillRect(0, 0, 480, 320);
        c.fillStyle = "blue";
        c.fillRect(frame++ % 120, 0, 50, 320);
      }, 75);
      window.captures.push(stream);
      if (window.delay)
        await new Promise<void>((resolve) => {
          window.grant = resolve;
        });
      return stream;
    };
  });
}

export async function pair(a: Page, b: Page, legacy = false) {
  await Promise.all([enter(a, false), enter(b, legacy)]);
  await connect(a, b, legacy);
}
export async function connect(a: Page, b: Page, legacy = false) {
  await click(a, "Create invite");
  await click(b, "Join with code");
  await b
    .getByLabel("Invite code")
    .fill(await a.getByLabel("Your code").inputValue());
  await click(b, "Create answer");
  await a
    .getByLabel("Answer code")
    .fill(await b.getByLabel("Your code").inputValue());
  await click(a, "Connect");
  for (const p of [a, b]) {
    await expect(p.getByText("Connected · Direct")).toBeVisible({
      timeout: 20000,
    });
    if (!legacy)
      await expect(button(p, "Live files")).toContainText(
        "Share with partner",
        { timeout: 10000 },
      );
  }
}
export async function choose(
  p: Page,
  file: string | { name: string; buffer: Buffer; mimeType: string },
  sticker = false,
) {
  const pending = p.waitForEvent("filechooser");
  await click(p, sticker ? "Choose sticker" : "Choose file");
  await (await pending).setFiles(file);
}
export async function offer(
  p: Page,
  file: string | { name: string; buffer: Buffer; mimeType: string },
  sticker = false,
) {
  await choose(p, file, sticker);
  await click(p, "Offer file");
  await expect(
    p.getByRole("dialog").getByText("Waiting for acceptance"),
  ).toBeVisible();
}
export async function accept(from: Page, to: Page) {
  await click(to, "Accept file");
  await expect(
    to.getByRole("dialog").getByText("Received and verified"),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    from.getByRole("dialog").getByText("Partner verified receipt"),
  ).toBeVisible();
}
export async function clear(from: Page, to: Page) {
  await click(from, "Clear sent");
  await click(to, "Clear received");
}
export async function sendText(
  from: Page,
  to: Page,
  message = "Text during transfer",
) {
  await from.getByLabel("Live message", { exact: true }).fill(message);
  await click(from, "Send live message");
  await expect(
    to.getByRole("log").getByText(message, { exact: true }),
  ).toHaveCount(1);
  await expect(from.getByRole("log").getByText(/Delivered/)).toBeVisible();
}
export async function stopped(p: Page) {
  await expect
    .poll(() =>
      p.evaluate(
        () =>
          window.captures.every((s) =>
            s.getTracks().every((t) => t.readyState === "ended"),
          ) && window.pcTest.getSenders().every((s) => !s.track),
      ),
    )
    .toBe(true);
}
