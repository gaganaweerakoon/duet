import { test, expect, tap } from "./fixture";
import { activities } from "../../../src/paired/together/activities";

test("empty state, mood after reconnect, conflicting edits, deletion and plans", async ({
  relay,
}) => {
  const [a, b] = relay.pages;
  await a.evaluate(() => (window as any).connect(false));
  await tap(a, /My mood/);
  await tap(a, /Sunny/);
  await a.evaluate(() => (window as any).connect(true));
  await expect(
    b.getByRole("img", { name: /Partner mood.*Sunny/ }),
  ).toBeVisible();
  await tap(a, /My mood/);
  await tap(a, "Clear mood");
  await expect(b.getByRole("img", { name: /Partner mood/ })).toHaveCount(0);
  for (const p of [a, b]) {
    await tap(p, "Notes");
    await expect(p.getByText("No notes yet")).toBeVisible();
  }
  await a.getByLabel("New note").fill("Original");
  await tap(a, "Add note");
  for (const [i, p] of relay.pages.entries()) {
    await tap(p, "Edit note");
    await p
      .getByLabel("Edit note", { exact: true })
      .filter({ visible: true })
      .and(p.locator("textarea"))
      .fill("Edit " + i);
  }
  await Promise.all(relay.pages.map((p) => tap(p, "Save note")));
  const expected = activities(relay.events).notes[0].text;
  for (const p of relay.pages)
    await expect(p.locator("article")).toHaveText(expected);
  await tap(b, "Edit note");
  await tap(a, "Delete note");
  await tap(a, "Delete for both");
  await expect(b.getByRole("alert")).toContainText("deleted");
  await relay.add(false, "notes", {
    v: 1,
    kind: "edit",
    text: "Late",
    target: relay.events.find((e) => e.kind === "notes")!.id,
  });
  for (const p of relay.pages) {
    await expect(p.locator("article")).toHaveCount(0);
    await tap(p, "Close");
    await tap(p, "Bucket list");
  }
  await a.getByLabel("New plan").fill("Hike");
  await tap(a, "Add plan");
  await b.getByRole("checkbox").tap();
  await expect(a.getByRole("checkbox")).toBeChecked();
  await a.getByRole("checkbox").tap();
  await expect(b.getByRole("checkbox")).not.toBeChecked();
});
test("normalized drawing, author-scoped undo and coordinated clear", async ({
  relay,
}) => {
  const [a, b] = relay.pages;
  for (const p of relay.pages) await tap(p, "Draw together");
  const paths = (p: typeof a) =>
    p.locator('svg[aria-label="Shared canvas"] path');
  const draw = async (p: typeof a) => {
    const r = (await p
      .getByLabel("Shared canvas", { exact: true })
      .boundingBox())!;
    await p.mouse.move(r.x + r.width * 0.2, r.y + r.height * 0.2);
    await p.mouse.down();
    await p.mouse.move(r.x + r.width * 0.7, r.y + r.height * 0.8, {
      steps: 12,
    });
    await p.mouse.up();
  };
  await draw(a);
  await expect(paths(b)).toHaveCount(1);
  expect(await paths(a).first().getAttribute("d")).toEqual(
    await paths(b).first().getAttribute("d"),
  );
  await relay.add(false, "drawing", {
    v: 1,
    kind: "undo",
    target: relay.events[0].id,
  });
  await draw(b);
  await expect(paths(a)).toHaveCount(2);
  await tap(b, "Undo my stroke");
  await expect(paths(a)).toHaveCount(1);
  await tap(a, "Clear shared canvas");
  await tap(a, "Clear for both");
  await relay.add(false, "drawing", relay.events[0].data);
  await expect(paths(b)).toHaveCount(0);
});
test("defer once, reject expired gestures, respect reduced motion and clear on unpair", async ({
  relay,
}) => {
  const [a, b] = relay.pages;
  await b.evaluate(() => (window as any).show(false));
  await a.emulateMedia({ reducedMotion: "reduce" });
  await relay.add(true, "gesture", { kind: "hug" }, { expires: Date.now() });
  await relay.add(true, "gesture", { kind: "kiss" });
  await expect(a.getByRole("status")).toHaveText(/sent a kiss/);
  await expect(b.getByRole("status")).toHaveCount(0);
  await b.evaluate(() => (window as any).show(true));
  await expect(b.getByRole("status")).toHaveText(/got a kiss/);
  expect(await b.evaluate(() => (window as any).haptics)).toEqual([
    [35, 50, 35],
  ]);
  await expect(b.getByRole("status")).toHaveCount(0);
  await relay.deliver();
  await relay.add(false, "gesture", { kind: "hug" });
  await expect(a.getByRole("status")).toHaveText(/got a hug/);
  expect(await a.evaluate(() => (window as any).haptics)).toEqual([]);
  await b.evaluate(() => (window as any).pairing(false));
  await expect(b.getByRole("status")).toHaveCount(0);
  expect(await b.evaluate(() => (window as any).haptics)).toEqual([
    [35, 50, 35],
    0,
  ]);
});

test("bounded payloads, field-level edits and no resurrection on duplicate add", () => {
  const item = (id: string, kind: string, data: Record<string, unknown>) => ({
    id,
    kind,
    own: true,
    at: 1000,
    data: { v: 1, ...data },
  });
  const plan = item("p", "plans", { kind: "add", text: "First" });
  const bad = [
    item("x", "notes", { kind: "add", text: "-".repeat(1001) }),
    item("y", "drawing", {
      kind: "stroke",
      board: "",
      ink: { width: 4, color: 1, points: [2, 1001] },
    }),
    item("z", "drawing", {
      kind: "stroke",
      board: "",
      ink: { width: 4, color: 1, points: Array(802).fill(1) },
    }),
    item("a", "notes", { kind: "add", text: "Unsent", v: 2 }),
    item("b", "plans", { kind: "add", text: 1 }),
  ];
  const events = [
    ...bad,
    plan,
    item("c", "plans", { kind: "done", target: "p", value: true }),
    item("d", "plans", { kind: "edit", target: "p", text: "New text" }),
  ];
  expect(activities(events)).toEqual({
    notes: [],
    lines: [],
    board: "",
    plans: [{ id: "p", text: "New text", done: true }],
  });
  expect(
    activities([
      ...events,
      item("f", "plans", { kind: "remove", target: "p" }),
      plan,
    ]).plans,
  ).toHaveLength(0);
});
test("rejected writes keep the draft and show a retry path", async ({
  relay,
}) => {
  const [a] = relay.pages;
  await a.evaluate(() => {
    const w = window as any;
    w.restore = w.sendEvent;
    w.sendEvent = async () => {
      throw Error("Test storage rejection");
    };
  });
  await tap(a, "Notes");
  const draft = a.getByLabel("New note");
  await draft.fill("Remember");
  await tap(a, "Add note");
  await expect(a.getByRole("alert")).toContainText("Couldn’t save");
  await expect(draft).toHaveValue("Remember");
  await a.evaluate(() => {
    const w = window as any;
    w.sendEvent = w.restore;
  });
  await tap(a, "Add note");
  await expect(a.locator("article")).toHaveText("Remember");
  await relay.add(
    true,
    "notes",
    { v: 1, kind: "add", text: "Failed" },
    { failed: true },
  );
  await tap(a, "Retry");
  await expect(a.getByRole("status")).toContainText("Retry failed");
  await expect(a.locator("article")).toHaveCount(1);
});
