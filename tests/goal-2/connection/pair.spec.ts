import { test, expect } from "@playwright/test";
import {
  button,
  tap,
  enter,
  device,
  create,
  paste,
  connected,
  send,
} from "./devices";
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

test("two racing browsers produce one peer and a consumed code cannot be replayed", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const peers = await Promise.all([
    device(browser, baseURL),
    device(browser, baseURL),
  ]);
  try {
    await Promise.all([a, ...peers].map(enter));
    const invite = await create(a);
    await Promise.all(peers.map((p) => paste(p, invite)));
    const claims = peers.map((p) => p.waitForResponse("**/api/pair/join"));
    await Promise.all(peers.map((p) => tap(p, "Join")));
    const results = (await Promise.all(claims)).map((r) => r.status());
    expect(results.filter((s) => s === 200)).toHaveLength(1);
    const winner = peers[results.indexOf(200)],
      loser = peers[results.findIndex((s) => s !== 200)];
    await expect(loser.getByRole("alert")).toContainText(/claimed|used/);
    await connected(a, winner);
    await send(winner, a, "Just us");
    await paste(loser, invite);
    await tap(loser, "Join");
    await expect(loser.getByRole("alert")).toContainText("already been used");
    await expect(loser.getByLabel("Live message", { exact: true })).toHaveCount(
      0,
    );
  } finally {
    await Promise.all(peers.map((p) => p.close()));
  }
});

for (const exit of [
  "Cancel pairing",
  "Use manual pairing",
  "Leave live chat",
]) {
  test(
    exit + " aborts an outstanding poll and revokes the invite",
    async ({ page }) => {
      await enter(page);
      // Hold the response until we see the browser itself abort the fetch.
      await page.route("**/api/pair/poll", () => {});
      const polling = page.waitForRequest("**/api/pair/poll");
      const invite = await create(page);
      const request = await polling;
      const aborted = page.waitForEvent("requestfailed", (r) => r === request);
      const canceled = page.waitForResponse("**/api/pair/cancel");
      await tap(page, exit);
      expect((await canceled).ok()).toBe(true);
      await aborted;
      if (exit === "Leave live chat") {
        await expect(button(page, "Menu")).toBeVisible();
        await tap(page, "Menu");
        await tap(page, "Live chat");
      }
      if (exit === "Use manual pairing") {
        await expect(button(page, "Create invite")).toBeEnabled();
        await expect(button(page, "Create quick invite")).toHaveCount(0);
        await tap(page, "Back to pairing options");
      }
      await paste(page, invite);
      await tap(page, "Join");
      await expect(page.getByRole("alert")).toContainText("canceled");
    },
  );
}

test("late creation is revoked without disturbing the next attempt", async ({
  page,
}) => {
  await enter(page);
  let resume!: () => void;
  const held = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let received!: () => void;
  const allocated = new Promise<void>((resolve) => {
    received = resolve;
  });
  await page.route(
    "**/api/pair/create",
    async (route) => {
      const response = await route.fetch();
      received();
      await held;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await tap(page, "Create quick invite");
  await allocated;
  await tap(page, "Cancel pairing");
  await tap(page, "Join quick invite");
  const canceled = page.waitForResponse("**/api/pair/cancel");
  resume();
  expect((await canceled).ok()).toBe(true);
  await expect(page.getByLabel("Quick invite code")).toBeVisible();
  await expect(page.getByLabel("Your quick invite")).toHaveCount(0);
  await tap(page, "Cancel pairing");
});

test("expiry and going offline both stop the old attempt", async ({ page }) => {
  await page.clock.install();
  await enter(page);
  await create(page);
  await page.clock.fastForward(151000);
  await expect(page.getByRole("alert")).toContainText("Invite expired");
  await create(page);
  await page.context().setOffline(true);
  await expect(page.getByRole("alert")).toContainText("Network lost");
  await page.context().setOffline(false);
  await expect(button(page, "Create quick invite")).toBeEnabled();
  await expect(page.getByLabel("Your quick invite")).toHaveCount(0);
});

test("an interrupted poll retries and retrieves a real answer", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await device(browser, baseURL);
  try {
    await Promise.all([enter(a), enter(b)]);
    await a.route("**/api/pair/poll", (r) => r.abort(), { times: 1 });
    await paste(b, await create(a));
    await expect(a.getByText(/Connection interrupted/)).toBeVisible();
    await tap(b, "Join");
    await connected(a, b);
    await send(a, b, "Recovered");
  } finally {
    await b.close();
  }
});

test("outage and missing middleware leave manual two-way pairing available", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await device(browser, baseURL);
  try {
    await Promise.all([enter(a), enter(b)]);
    await a.route("**/api/pair/**", (r) => r.abort());
    await b.route("**/api/pair/**", (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
    );
    await tap(a, "Create quick invite");
    await expect(a.getByRole("alert")).toContainText("unreachable");
    await paste(b, "broken");
    await tap(b, "Join");
    await expect(b.getByRole("alert")).toContainText("Paste the whole");
    await b.getByLabel("Quick invite code").fill("Duet2." + "x".repeat(32));
    await tap(b, "Join");
    await expect(b.getByRole("alert")).toContainText("unavailable");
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
    await connected(a, b);
    await send(a, b, "Still here?");
    await send(b, a, "Yes");
  } finally {
    await b.close();
  }
});

test("clipboard denial keeps the whole code selectable on a narrow touch screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await enter(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new DOMException("Denied", "NotAllowedError");
        },
      },
    });
  });
  const invite = await create(page);
  await tap(page, "Copy code");
  await expect(page.getByText("Select and copy the code above.")).toBeVisible();
  const code = page.getByLabel("Your quick invite");
  await code.tap();
  expect(
    await code.evaluate(
      (el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart,
    ),
  ).toBe(invite.length);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await tap(page, "Cancel pairing");
});

test("a joiner can withdraw an answer before pickup and both can start over", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await device(browser, baseURL);
  try {
    await Promise.all([enter(a), enter(b)]);
    let resume!: () => void;
    const paused = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await a.route(
      "**/api/pair/poll",
      async (r) => {
        await paused;
        await r.continue();
      },
      { times: 1 },
    );
    const invite = await create(a);
    await paste(b, " " + invite.slice(0, 20) + "\n" + invite.slice(20));
    const answered = b.waitForResponse("**/api/pair/answer");
    await tap(b, "Join");
    expect((await answered).ok()).toBe(true);
    const canceled = b.waitForResponse("**/api/pair/cancel");
    await tap(b, "Cancel pairing");
    expect((await canceled).ok()).toBe(true);
    resume();
    await expect(a.getByRole("alert")).toContainText("canceled");
    await paste(a, await create(b));
    await tap(a, "Join");
    await connected(a, b);
    await send(a, b, "New invitation");
  } finally {
    await b.close();
  }
});
