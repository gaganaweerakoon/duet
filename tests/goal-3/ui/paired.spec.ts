import { test, expect, type Page, type Browser } from "@playwright/test";
import { existsSync } from "node:fs";

test.skip(
  !existsSync("src/paired/pair.ts") || !existsSync("src/paired/Chat.tsx"),
  "Run these tests with the pairing and chat workspaces present.",
);
test.setTimeout(90000);

const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const tap = (p: Page, name: string | RegExp) => button(p, name).tap();
async function launch(
  browser: Browser,
  baseURL: string | undefined,
  width = 360,
) {
  const page = await browser.newPage({
    baseURL,
    viewport: { width, height: 760 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => {
    Object.defineProperty(window, "RTCPeerConnection", {
      value: undefined,
      configurable: true,
    });
  });
  return page;
}
async function start(browser: Browser, baseURL?: string) {
  const a = await launch(browser, baseURL, 320),
    b = await launch(browser, baseURL, 412);
  try {
    await a.goto("/");
    await a.getByLabel("Your name").fill("River");
    await tap(a, "Create invitation");
    const code = await a.getByLabel("Invitation code").inputValue();
    await b.goto("/#invite=" + encodeURIComponent(code));
    await expect(
      b.getByRole("heading", { name: "Join this invitation?" }),
    ).toBeVisible();
    expect(b.url().includes(code)).toBe(false);
    await b.getByLabel("Your name").fill("Robin");
    await tap(b, "Confirm and join");
    for (const p of [a, b])
      await expect(button(p, "The codes match")).toBeVisible({
        timeout: 20000,
      });
    const codes = await Promise.all(
      [a, b].map((p) => p.locator(".d-safety strong").textContent()),
    );
    expect(!!codes[0] && codes[0] === codes[1]).toBe(true);
    for (const p of [a, b]) await tap(p, "The codes match");
    return { a, b };
  } catch (e) {
    await Promise.all([a.close(), b.close()]);
    throw e;
  }
}
async function message(p: Page, value: string) {
  await p.getByRole("textbox", { name: "Message", exact: true }).fill(value);
  await tap(p, "Send");
}

test("two devices verify, read a real message, resume after reload and revoke", async ({
  browser,
  baseURL,
}) => {
  const { a, b } = await start(browser, baseURL);
  try {
    await expect(button(a, "Chat with Robin")).toContainText(
      "Start your conversation",
    );
    await tap(a, "Chat with Robin");
    await message(a, "Shall we go?");
    await expect(button(b, "Chat with River")).toContainText("Shall we go?", {
      timeout: 15000,
    });
    await expect(b.getByLabel("1 unread")).toBeVisible();
    await tap(b, "Chat with River");
    await expect(b.getByRole("log")).toContainText("Shall we go?");
    await message(b, "On my way");
    await expect(a.getByRole("log")).toContainText("On my way", {
      timeout: 15000,
    });
    await b.goBack();
    await expect(button(b, "Chat with River")).toBeVisible();
    await expect(b.getByLabel("1 unread")).toHaveCount(0, { timeout: 12000 });
    await Promise.all([a.reload(), b.reload()]);
    await expect(button(a, "Chat with Robin")).toContainText("On my way");
    await tap(a, "Settings");
    await tap(a, "End pairing");
    await expect(a.getByRole("dialog")).toBeVisible();
    await a.goBack();
    await expect(a.getByRole("dialog")).toHaveCount(0);
    await tap(a, "End pairing");
    await tap(a, "End pairing for both");
    for (const p of [a, b]) {
      await expect(p.getByLabel("Your name")).toBeVisible({ timeout: 20000 });
      await expect(p.getByText("On my way")).toHaveCount(0);
    }
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});

test("profile reaches the partner while appearance stays on the device", async ({
  browser,
  baseURL,
}) => {
  const { a, b } = await start(browser, baseURL);
  try {
    await tap(a, "Settings");
    await tap(a, /Edit profile/);
    const name = "Alexandra Rivera with a really long name";
    await a.getByLabel("Your name").fill(name);
    await a
      .getByLabel("Profile photo", { exact: true })
      .setInputFiles("public/brand/duet-icon-512.png");
    await expect(a.locator(".d-profile img")).toBeVisible();
    await tap(a, "Save profile");
    await expect(button(b, "Chat with " + name)).toBeVisible({
      timeout: 16000,
    });
    await expect(b.locator(".d-avatar img").first()).toBeVisible();
    await tap(a, /Appearance/);
    await tap(a, "OLED");
    await tap(a, "Ocean");
    await a
      .getByLabel("Background photo")
      .setInputFiles("public/brand/duet-icon-512.png");
    await expect(button(a, "Custom")).toHaveAttribute("aria-pressed", "true");
    await a.reload();
    await tap(a, "Chat with Robin");
    await expect(a.locator("html")).toHaveAttribute("data-oled", "true");
    await expect(a.locator(".d-chat")).toHaveCSS("background-image", /blob:/);
    await tap(b, "Chat with " + name);
    await expect(b.locator(".d-chat")).toHaveCSS(
      "background-image",
      /stars-flowers/,
    );
    await expect(b.locator("html")).toHaveAttribute("data-oled", "false");
    await a.goBack();
    await tap(a, "Settings");
    await tap(a, /Permissions/);
    await expect(a.getByText("Microphone", { exact: true })).toBeVisible();
    await a.goBack();
    await tap(a, /Storage/);
    await expect(a.getByText(/MB used/)).toBeVisible();
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
