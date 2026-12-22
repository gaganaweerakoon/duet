import { test as base, expect, type Page } from "@playwright/test";

export const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
export const click = (p: Page, name: string | RegExp) =>
  button(p, name).click();
export const field = (p: Page) => p.getByLabel("Live message", { exact: true });
export const log = (p: Page) => p.getByRole("log");
export const item = (p: Page, text: string) =>
  log(p)
    .locator("[data-row]")
    .filter({ has: p.locator(".body-text").getByText(text, { exact: true }) });
export const bubble = (p: Page, text: string) =>
  log(p)
    .getByText(text, { exact: true })
    .locator("xpath=ancestor::*[@data-row][1]")
    .first();
export const tools = async (p: Page, name: string | RegExp) => {
  await click(p, "Live message tools");
  await click(p, name);
};
export async function enter(p: Page) {
  await p.goto("/");
  await click(p, "Menu");
  await click(p, "Live chat");
}
export async function pair(a: Page, b: Page) {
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
    await expect(p.getByText(/Checking messaging support/)).toHaveCount(0);
  }
}
export async function send(p: Page, text: string) {
  await field(p).fill(text);
  await click(p, "Send live message");
}
export async function action(p: Page, text: string, name: string) {
  await bubble(p, text)
    .getByRole("button", { name: "Live message actions" })
    .click();
  await click(p, name);
}
export async function keep(p: Page) {
  await tools(p, "Local history");
  await click(p, "Save this session locally");
  await expect(
    p.getByText("Local history enabled for this session"),
  ).toBeVisible();
  await expect(p.getByText("Saving locally…")).toHaveCount(0);
  await click(p, "Close");
}
export const test = base.extend<{ peers: [Page, Page] }>({
  peers: async ({ page, browser, baseURL }, use) => {
    const b = await browser.newPage({
      baseURL,
      isMobile: true,
      hasTouch: true,
      viewport: { width: 320, height: 640 },
    });
    try {
      await Promise.all([enter(page), enter(b)]);
      await use([page, b]);
    } finally {
      await b.close();
    }
  },
});

// Fault injection wraps the native sender only. Frames that arrive at the
// other browser always travel through the actual RTCPeerConnection.
declare global {
  interface Window {
    wire: {
      channel: RTCDataChannel;
      hold: string[];
      saved: string[];
      sent: Record<string, number>;
      dropPosts: boolean;
      release: (reverse?: boolean) => void;
      write: (data: string) => void;
    };
  }
}
export async function observe(p: Page) {
  await p.evaluate(() => {
    const create = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (label, options) {
      const channel = create.call(this, label, options);
      if (label === "duet-messages-v1") {
        const write = channel.send.bind(channel);
        const state: Window["wire"] = {
          channel,
          hold: [],
          saved: [],
          sent: {},
          dropPosts: false,
          write,
          release(reverse = false) {
            state.hold = [];
            const frames = state.saved.splice(0);
            if (reverse) frames.reverse();
            frames.forEach((data) => write(data));
          },
        };
        window.wire = state;
        Object.defineProperty(channel, "send", {
          value: (raw: string) => {
            const { kind } = JSON.parse(raw);
            state.sent[kind] = (state.sent[kind] || 0) + 1;
            if (state.dropPosts && kind === "post")
              throw new DOMException("Write unavailable", "OperationError");
            if (state.hold.includes(kind)) state.saved.push(raw);
            else write(raw);
          },
        });
      }
      return channel;
    };
  });
}
