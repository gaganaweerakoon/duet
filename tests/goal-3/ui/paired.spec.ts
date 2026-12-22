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
    // A visit alone must not clear the badge. The chat owner emits a receipt
    // only after the row has been visible in a focused foreground timeline.
    await b.bringToFront();
    await expect(
      a.getByRole("log").getByText("Read", { exact: true }),
    ).toBeVisible({ timeout: 15000 });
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

test("compact chat handles large text, rotation, Back, sheets and music navigation", async ({
  browser,
  baseURL,
}) => {
  const { a, b } = await start(browser, baseURL);
  try {
    await a.emulateMedia({ reducedMotion: "reduce" });
    await a.evaluate(() => (document.documentElement.style.fontSize = "125%"));
    await tap(a, "Chat with Robin");
    await a.setViewportSize({ width: 320, height: 320 });
    const input = a.getByRole("textbox", { name: "Message", exact: true });
    await input.fill("Keep this draft");
    await expect(input).toBeInViewport();
    await expect(button(a, "Send")).toBeInViewport({ ratio: 0.95 });
    await a.setViewportSize({ width: 740, height: 320 });
    await expect(input).toHaveValue("Keep this draft");
    await a.goBack();
    await expect(button(a, "Chat with Robin")).toBeFocused();
    await tap(a, "Settings");
    await tap(a, /Appearance/);
    await a.goBack();
    await expect(button(a, /Appearance/)).toBeFocused();
    await tap(a, "End pairing");
    await expect(button(a, "Keep pairing")).toBeFocused();
    await a.keyboard.press("Escape");
    await expect(a.getByRole("dialog")).toHaveCount(0);
    await expect(button(a, "End pairing")).toBeFocused();
    await a.setViewportSize({ width: 320, height: 640 });
    if (existsSync("src/paired/Music.tsx")) {
      const youtube: string[] = [];
      a.on("request", (r) => {
        if (/(youtube|ytimg)/i.test(new URL(r.url()).hostname))
          youtube.push(r.method());
      });
      await tap(a, "Us");
      await tap(a, /Listen together/i);
      await expect(
        a.getByRole("dialog", { name: /Listen together/i }),
      ).toBeVisible();
      await a.goBack();
      await expect(a.getByRole("dialog")).toHaveCount(0);
      expect(youtube).toEqual([]);
    }
    await tap(a, "Chats");
    await tap(a, "Chat with Robin");
    await expect(input).toHaveValue("Keep this draft");
    await expect(input).toHaveCount(1);
    expect(
      await a
        .locator(".d-header")
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).toBe(true);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});

test("offline unpair is pending until reconnect, and re-pairing starts clean", async ({
  browser,
  baseURL,
}) => {
  const { a, b } = await start(browser, baseURL);
  try {
    await tap(a, "Chat with Robin");
    await message(a, "Old conversation");
    await expect(button(b, "Chat with River")).toContainText(
      "Old conversation",
      { timeout: 16000 },
    );
    await a.goBack();
    await tap(a, "Settings");
    await a.context().setOffline(true);
    await tap(a, "End pairing");
    await tap(a, "End pairing for both");
    await expect(a.getByText("Waiting to disconnect")).toBeVisible();
    await expect(button(a, "Create invitation")).toHaveCount(0);
    await expect(button(b, "Chat with River")).toBeVisible();
    await a.context().setOffline(false);
    for (const p of [a, b])
      await expect(p.getByLabel("Your name")).toBeVisible({ timeout: 21000 });
    await b.getByLabel("Your name").fill("Summer");
    await tap(b, "Create invitation");
    await a.getByLabel("Your name").fill("Spring");
    await tap(a, "Join with an invitation");
    await a
      .getByLabel("Invitation", { exact: true })
      .fill(await b.getByLabel("Invitation code").inputValue());
    await tap(a, "Review invitation");
    await tap(a, "Confirm and join");
    for (const p of [a, b]) {
      await tap(p, "The codes match");
      await expect(p.getByText("Start your conversation")).toBeVisible();
      await tap(p, /Chat with/);
      await expect(p.getByRole("log")).not.toContainText("Old conversation");
    }
    await message(a, "A fresh start");
    await expect(b.getByRole("log")).toContainText("A fresh start", {
      timeout: 15000,
    });
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});

test("cancel invalidates the code, clipboard denial allows manual select and paste needs approval", async ({
  browser,
  baseURL,
}) => {
  const a = await launch(browser, baseURL),
    b = await launch(browser, baseURL);
  try {
    await a.goto("/");
    await a.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", { value: undefined }),
    );
    await a.getByLabel("Your name").fill("Taylor");
    await tap(a, "Create invitation");
    const invite = a.getByLabel("Invitation code");
    const code = await invite.inputValue();
    await tap(a, "Copy invitation");
    await expect(a.getByText(/copy it manually/)).toBeVisible();
    expect(
      await invite.evaluate(
        (e: HTMLTextAreaElement) => e.selectionEnd - e.selectionStart,
      ),
    ).toEqual(code.length);
    await tap(a, "Cancel invitation");
    await expect(button(a, "Create invitation")).toBeVisible();
    await b.goto("/");
    await b.getByLabel("Your name").fill("Em");
    await tap(b, "Join with an invitation");
    const field = b.getByLabel("Invitation", { exact: true });
    await field.fill("https://invalid.example/#invite=" + code);
    await tap(b, "Review invitation");
    await expect(b.getByRole("alert")).toContainText("Paste a complete code");
    await field.fill(baseURL + "/#invite=" + code);
    await tap(b, "Review invitation");
    await tap(b, "Confirm and join");
    await expect(b.getByRole("alert")).toContainText(/expired|already used/);
    await expect(button(b, "The codes match")).toHaveCount(0);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
