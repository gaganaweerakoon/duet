import { test, expect } from "@playwright/test";
test("fresh launch offers a name, never opens sample chat or loads demo media", async ({
  page,
}) => {
  const sample: string[] = [];
  page.on("request", (r) => {
    if (/\/(images|gifs)\/|\.mp3/.test(r.url())) sample.push(r.resourceType());
  });
  await page.goto("/");
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create invitation" }),
  ).toBeDisabled();
  await expect(page.getByText(/Mira|Thinking of you|Reset demo/)).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Join with an invitation" }).tap();
  await expect(page.getByLabel("Invitation", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).tap();
  await expect(page.getByLabel("Your name")).toBeVisible();
  expect(sample).toEqual([]);
});
test("an incoming invitation requires confirmation and leaves no URL or history payload", async ({
  page,
}) => {
  const code =
    "D3." +
    crypto.randomUUID() +
    "." +
    crypto.randomUUID().replaceAll("-", "") +
    "x".repeat(11);
  const joins: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(code) || r.url().endsWith("/join"))
      joins.push(r.method());
  });
  await page.goto("/#invite=" + code);
  await expect(
    page.getByRole("heading", { name: "Join this invitation?" }),
  ).toBeVisible();
  expect(await page.evaluate(() => location.hash + location.search)).toBe("");
  expect(
    await page.evaluate((s) => JSON.stringify(history.state).includes(s), code),
  ).toBe(false);
  await page.getByLabel("Your name").fill("River");
  await page.getByRole("button", { name: "Cancel" }).tap();
  expect(joins).toEqual([]);
});
