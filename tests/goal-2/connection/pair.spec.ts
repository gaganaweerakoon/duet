import { test, expect, type Page, type Browser } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
const tap = (page: Page, name: string) => button(page, name).tap();
async function enter(page: Page) {
  page.setDefaultTimeout(12000);
  await page.goto("/");
  await tap(page, "Menu");
  await tap(page, "Live chat");
}
function device(browser: Browser, baseURL: string | undefined) {
  return browser.newPage({
    baseURL,
    viewport: { width: 360, height: 760 },
    isMobile: true,
    hasTouch: true,
  });
}
async function create(page: Page) {
  await tap(page, "Create quick invite");
  return page.getByLabel("Your quick invite").inputValue();
}
async function paste(page: Page, value: string) {
  await tap(page, "Join quick invite");
  await page.getByLabel("Quick invite code").fill(value);
}
async function connected(...pages: Page[]) {
  for (const page of pages)
    await expect(page.getByText("Connected · Direct")).toBeVisible({
      timeout: 20000,
    });
}
async function send(from: Page, to: Page, text: string) {
  await from.getByLabel("Live message", { exact: true }).fill(text);
  await expect(to.getByText("Typing…")).toBeVisible();
  await tap(from, "Send live message");
  await expect(to.getByRole("log").getByText(text)).toHaveCount(1);
  await expect(from.getByRole("log").getByText(/Delivered/)).toBeVisible();
}

test("one explicit join exchanges both directions on real WebRTC", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await device(browser, baseURL);
  try {
    await Promise.all([enter(a), enter(b)]);
    const invite = await create(a);
    await paste(b, invite);
    await expect(a.getByText("Waiting for someone to join…")).toBeVisible();
    await tap(b, "Join");
    await connected(a, b);
    await send(a, b, "Beach walk?");
    await send(b, a, "See you there");
    await tap(a, "Leave live chat");
    await expect(b.getByText("Disconnected")).toBeVisible({ timeout: 15000 });
  } finally {
    await b.close();
  }
});
