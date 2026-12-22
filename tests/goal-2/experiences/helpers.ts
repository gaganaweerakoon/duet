import { expect, type Page } from "@playwright/test";

export function button(page: Page, name: string | RegExp) {
  return page.getByRole("button", { name, exact: typeof name === "string" });
}
export const tap = (page: Page, name: string | RegExp) =>
  button(page, name).tap();
export const sheet = (page: Page) => page.getByRole("dialog");
export const back = (page: Page) => tap(page, "Back to activities");
export async function open(page: Page) {
  await tap(page, "Live activities");
  await expect(sheet(page).getByText(/My mood/)).toBeVisible();
}

declare global {
  interface Window {
    activity: RTCDataChannel;
    usFrames: string[];
    drop: string;
    buzzes: number;
    suppress: boolean;
  }
}

// Faults only affect traffic on channel 6. Pairing, SCTP, media and the
// other peer's application are real. No fixtures are logged or persisted.
export async function enter(page: Page, unsupported = false) {
  page.setDefaultTimeout(10000);
  await page.addInitScript((unsupported) => {
    window.usFrames = [];
    window.buzzes = 0;
    navigator.vibrate = () => {
      window.buzzes++;
      return true;
    };
    const create = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (label, options) {
      if (options?.id !== 6) return create.call(this, label, options);
      if (unsupported)
        throw new DOMException("unsupported", "NotSupportedError");
      const ch = create.call(this, label, options);
      window.activity = ch;
      const send = ch.send.bind(ch);
      ch.send = ((frame: string) => {
        window.usFrames.push(frame);
        if (window.usFrames.length > 256) window.usFrames.shift();
        const m = JSON.parse(frame);
        if (window.suppress) return;
        if (window.drop === m.kind) {
          window.drop = "";
          return;
        }
        send(frame);
      }) as typeof ch.send;
      return ch;
    };
  }, unsupported);
  await page.goto("/");
  await tap(page, "Menu");
  await tap(page, "Live chat");
}
export async function connect(a: Page, b: Page) {
  await tap(a, "Create invite");
  await tap(b, "Join with code");
  await b
    .getByLabel("Invite code")
    .fill(await a.getByLabel("Your code").inputValue());
  await tap(b, "Create answer");
  await a
    .getByLabel("Answer code")
    .fill(await b.getByLabel("Your code").inputValue());
  await tap(a, "Connect");
  for (const p of [a, b])
    await expect(p.getByText("Connected · Direct")).toBeVisible({
      timeout: 20000,
    });
}
export async function pair(a: Page, b: Page) {
  await Promise.all([enter(a), enter(b)]);
  await connect(a, b);
  await Promise.all([open(a), open(b)]);
}
export async function repeat(page: Page, kind: string) {
  await page.evaluate((kind) => {
    const frame = window.usFrames.findLast(
      (f) => JSON.parse(f).action?.kind === kind,
    );
    if (!frame) throw Error("Operation was not emitted");
    window.activity.send(frame);
  }, kind);
}
export const synced = (p: Page) =>
  expect(sheet(p).getByText(/pending ·/)).toHaveCount(0);
