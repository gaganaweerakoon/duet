import { test, expect } from "@playwright/test";
import {
  button,
  open,
  pair,
  sheet,
  tap,
  back,
  repeat,
  synced,
  connect,
  enter,
} from "./helpers";

test("two moods, ACK loss, silent replay, Back and ordinary chat", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({
    baseURL,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 320, height: 640 },
  });
  try {
    await pair(a, b);
    for (const p of [a, b]) {
      expect(
        await p.evaluate(() => [
          window.activity.id,
          window.activity.label,
          window.activity.ordered,
          window.activity.negotiated,
        ]),
      ).toEqual([6, "duet-us-v1", true, true]);
      await tap(p, /My mood/);
    }
    await Promise.all([tap(a, /Sunny/), tap(b, /Cozy/)]);
    await expect(a.getByRole("heading", { name: /Cozy/ })).toBeVisible();
    await expect(b.getByRole("heading", { name: /Sunny/ })).toBeVisible();
    await tap(a, /My mood/);
    await tap(a, "Clear mood");
    await expect(b.getByRole("heading", { name: "No mood yet" })).toBeVisible();
    await synced(a);
    await b.evaluate(() => (window.drop = "ack"));
    await tap(a, /My mood/);
    await tap(a, /Happy/);
    await expect(b.getByRole("heading", { name: /Happy/ })).toBeVisible();
    await synced(a);
    expect(
      await a.evaluate(
        () =>
          window.usFrames.filter((s) =>
            JSON.parse(s).action?.value?.includes?.("Happy"),
          ).length,
      ),
    ).toBeGreaterThan(1);
    await repeat(a, "mood");
    await expect(button(a, "Thinking of you")).toHaveCount(0);
    expect(await b.evaluate(() => window.buzzes)).toBe(0);
    await b.goBack();
    await expect(sheet(b)).toHaveCount(0);
    await a.keyboard.press("Escape");
    await expect(sheet(a)).toHaveCount(0);
    await a.getByLabel("Live message", { exact: true }).fill("Still connected");
    await tap(a, "Send live message");
    await expect(b.getByRole("log").getByText("Still connected")).toBeVisible();
    await open(a);
    await expect(a.getByRole("heading", { name: /Cozy/ })).toBeVisible();
  } finally {
    await b.close();
  }
});

test("concurrent edits converge, deletion wins, and plans reopen across sheets", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await pair(a, b);
    for (const p of [a, b]) await tap(p, /Love notes/);
    await a.getByLabel("New note").fill("First line\nSecond line");
    await tap(a, "Add note");
    await expect(b.getByRole("article")).toContainText("Second line");
    await repeat(a, "add");
    for (const p of [a, b]) {
      await expect(p.getByRole("article")).toHaveCount(1);
      await tap(p, "Edit note");
      await sheet(p)
        .getByRole("textbox")
        .fill(p === a ? "Edit A" : "Edit B");
      await p.evaluate(() => (window.suppress = true));
    }
    await Promise.all([tap(a, "Save note"), tap(b, "Save note")]);
    for (const p of [a, b]) {
      await expect(p.getByRole("article")).toContainText(
        p === a ? "Edit A" : "Edit B",
      );
      await p.evaluate(() => (window.suppress = false));
    }
    for (const p of [a, b]) {
      await synced(p);
      await expect(p.getByRole("article")).toContainText("Edit B");
    }
    await tap(b, "Edit note");
    await sheet(b).getByRole("textbox").fill("Stale change");
    await tap(a, "Delete note");
    await Promise.all(
      [a, b].map((p) => p.evaluate(() => (window.suppress = true))),
    );
    await Promise.all([tap(a, "Delete for both"), tap(b, "Save note")]);
    await Promise.all(
      [a, b].map((p) => p.evaluate(() => (window.suppress = false))),
    );
    for (const p of [a, b]) {
      await synced(p);
      await expect(p.getByText("No notes yet")).toBeVisible();
      await back(p);
      await tap(p, /Bucket list/);
    }
    await b.getByLabel("New plan").fill("Picnic");
    await tap(b, "Add plan");
    await a.getByRole("checkbox", { name: "Picnic" }).tap();
    await expect(b.getByRole("checkbox")).toBeChecked();
    await tap(a, "Close activities");
    await tap(b, "Edit plan");
    await sheet(b).getByRole("textbox").fill("Morning picnic");
    await tap(b, "Save plan");
    await b.getByRole("checkbox").tap();
    await open(a);
    await tap(a, /Bucket list/);
    await expect(
      a.getByRole("checkbox", { name: "Morning picnic" }),
    ).not.toBeChecked();
    await tap(a, "Delete plan");
    await tap(a, "Delete for both");
    await expect(b.getByText("No plans yet")).toBeVisible();
  } finally {
    await b.close();
  }
});

test("unextended peer keeps text usable", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await enter(a);
    await enter(b, true);
    await connect(a, b);
    await tap(a, "Live activities");
    await expect(sheet(a).getByText(/compatible activities/)).toBeVisible({
      timeout: 10000,
    });
    await expect(button(a, "Hug")).toHaveCount(0);
    await tap(a, "Close activities");
    await b
      .getByLabel("Live message", { exact: true })
      .fill("Hello from the base channel");
    await tap(b, "Send live message");
    await expect(a.getByRole("log")).toContainText(
      "Hello from the base channel",
    );
  } finally {
    await b.close();
  }
});

test("a stalled queue is explicit and recovers in order on retry", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, hasTouch: true });
  try {
    await pair(a, b);
    for (const p of [a, b]) await tap(p, /Love notes/);
    await a.evaluate(() => (window.suppress = true));
    for (const text of ["First", "Second"]) {
      await a.getByLabel("New note").fill(text);
      await tap(a, "Add note");
    }
    await expect(a.getByRole("article")).toHaveCount(2);
    await expect(
      sheet(a).getByText("2 pending · No confirmation yet"),
    ).toBeVisible({ timeout: 10000 });
    await expect(b.getByText("No notes yet")).toBeVisible();
    await a.evaluate(() => (window.suppress = false));
    await tap(a, "Retry activities");
    await synced(a);
    await expect(b.getByRole("article")).toHaveText(["Second", "First"]);
    await b.evaluate(() => window.activity.close());
    await expect(sheet(a).getByText(/Activities disconnected/)).toBeVisible();
    await tap(a, "Close activities");
    await tap(b, "Close activities");
    await a
      .getByLabel("Live message", { exact: true })
      .fill("Base channel remains open");
    await tap(a, "Send live message");
    await expect(b.getByRole("log")).toContainText("Base channel remains open");
  } finally {
    await b.close();
  }
});
