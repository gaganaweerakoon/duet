import { expect, test } from "@playwright/test";

test("the standalone launch uses a scoped manifest and a valid local maskable icon", async ({
  page,
}) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe("/manifest.webmanifest");
  const response = await page.request.get(href!);
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    name: "Duet",
    id: "/",
    start_url: "/",
    display: "standalone",
    scope: "/",
  });
  const [icon] = manifest.icons;
  expect(icon.src).toMatch(/^\/brand\//);
  expect(icon.purpose).toContain("maskable");
  const dimensions = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, icon.src);
  expect(dimensions).toEqual([512, 512]);
  expect(dimensions.join("x")).toBe(icon.sizes);
});

test("the install option consumes a browser offer only on explicit activation", async ({
  page,
}) => {
  page.setDefaultTimeout(10000);
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).tap();
  await page.getByRole("button", { name: "Settings" }).tap();
  const install = page.getByRole("button", { name: /Install Duet/ });
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(install).toHaveCount(0);
  await page.evaluate(() => {
    const offer = Object.assign(
      new Event("beforeinstallprompt", { cancelable: true }),
      {
        prompt: async () => {
          document.body.dataset.prompted = "true";
        },
      },
    );
    window.dispatchEvent(offer);
  });
  await expect(install).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-prompted",
    "true",
  );
  await install.tap();
  await expect(page.locator("body")).toHaveAttribute("data-prompted", "true");
  await expect(install).toHaveCount(0);
});
