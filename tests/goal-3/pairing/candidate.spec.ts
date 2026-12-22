import { expect, test, type Page } from "@playwright/test";

const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const tap = async (p: Page, name: string | RegExp) =>
  button(p, name).tap({ timeout: 15000 });
const field = (p: Page) => p.getByLabel("Message", { exact: true });
async function openChat(p: Page, name: string) {
  if (!(await field(p).isVisible())) await tap(p, new RegExp(name));
  await expect(field(p)).toBeVisible();
}
async function send(p: Page, text: string) {
  await field(p).fill(text);
  await tap(p, "Send");
  await expect(field(p)).toHaveValue("");
}
async function pair(a: Page, b: Page) {
  await a.getByLabel("Your name").fill("Rowan");
  await tap(a, "Create invitation");
  const invite = await a
    .getByLabel("Invitation code")
    .inputValue({ timeout: 12000 });
  await tap(b, "Join with an invitation");
  await b.getByLabel("Your name").fill("Robin");
  await b.getByLabel("Invitation", { exact: true }).fill(invite);
  await tap(b, "Review invitation");
  await tap(b, "Confirm and join");
  for (const p of [a, b])
    await expect(button(p, "The codes match")).toBeVisible({ timeout: 12000 });
  expect(
    (await a.locator(".d-safety strong").textContent()) ===
      (await b.locator(".d-safety strong").textContent()),
  ).toBe(true);
  for (const p of [a, b]) await tap(p, "The codes match");
}
test("combined production entry exchanges real messages, mood and notes without WebRTC, reloads and revokes both sessions", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120000);
  const pages: Page[] = [];
  const errors: string[] = [];
  try {
    for (const width of [360, 412]) {
      const p = await browser.newPage({
        baseURL,
        isMobile: true,
        hasTouch: true,
        viewport: { width, height: 800 },
      });
      pages.push(p);
      p.on("pageerror", (e) => errors.push(e.name));
      await p.addInitScript(() =>
        Object.defineProperty(window, "RTCPeerConnection", {
          value: undefined,
        }),
      );
      await p.goto("/");
    }
    const [a, b] = pages;
    await pair(a, b);
    await tap(a, /My mood/);
    await tap(a, /Sunny/);
    await Promise.all([openChat(a, "Robin"), openChat(b, "Rowan")]);
    await expect(
      b.getByRole("img", { name: /Partner mood.*Sunny/ }),
    ).toBeVisible({ timeout: 15000 });
    await Promise.all([send(a, "Across networks"), send(b, "Both ways")]);
    for (const p of pages) {
      await expect(p.getByText("Across networks", { exact: true })).toBeVisible(
        { timeout: 15000 },
      );
      await expect(p.getByText("Both ways", { exact: true })).toBeVisible();
      expect(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await a.context().setOffline(true);
    await send(a, "After reconnect");
    await b.reload();
    await openChat(b, "Rowan");
    await expect(b.getByText("Across networks", { exact: true })).toBeVisible();
    await a.context().setOffline(false);
    await expect(b.getByText("After reconnect", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    for (const p of pages) {
      await tap(p, "Back");
      await tap(p, "Us");
      await tap(p, "Notes");
    }
    await a.getByLabel("New note").fill("Shared note");
    await tap(a, "Add note");
    await expect(b.getByText("Shared note", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    for (const p of pages) {
      await tap(p, "Close");
      await p.reload();
    }
    await tap(a, "Settings");
    await tap(a, "End pairing");
    await tap(a, "End pairing for both");
    for (const p of pages)
      await expect(p.getByLabel("Your name")).toBeVisible({ timeout: 15000 });
    await pair(a, b);
    await openChat(a, "Robin");
    await openChat(b, "Rowan");
    for (const p of pages)
      await expect(p.getByText("Across networks", { exact: true })).toHaveCount(
        0,
      );
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
});
