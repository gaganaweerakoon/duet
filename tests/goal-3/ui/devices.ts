import { expect, type Page, type Browser } from "@playwright/test";
const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const tap = (p: Page, name: string | RegExp) => button(p, name).tap();
async function launch(
  browser: Browser,
  baseURL: string | undefined,
  width = 360,
  rtc = false,
) {
  const page = await browser.newPage({
    baseURL,
    viewport: { width, height: 760 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(12000);
  if (!rtc) await disableRtc(page);
  return page;
}
async function disableRtc(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "RTCPeerConnection", {
      value: undefined,
      configurable: true,
    });
  });
}
async function start(browser: Browser, baseURL?: string, rtc = false) {
  const a = await launch(browser, baseURL, 320, rtc),
    b = await launch(browser, baseURL, 412, rtc);
  try {
    await pairPages(a, b);
    return { a, b };
  } catch (e) {
    await Promise.all([a.close(), b.close()]);
    throw e;
  }
}
async function pairPages(a: Page, b: Page) {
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
  return code;
}
async function message(p: Page, value: string) {
  await p.getByRole("textbox", { name: "Message", exact: true }).fill(value);
  await tap(p, "Send");
  await expect(
    p.getByRole("textbox", { name: "Message", exact: true }),
  ).toHaveValue("");
}

export { button, tap, launch, start, message, pairPages, disableRtc };
