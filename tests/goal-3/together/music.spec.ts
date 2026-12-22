import { test, expect } from "./fixture";
import { fixturePlayer, press, share, reading, drift } from "./player";
import { parseSong, metadata } from "../../../src/paired/together/youtube";
import {
  timeline,
  initial,
  selection,
} from "../../../src/paired/together/music";

test("only direct song links and bounded music data", () => {
  const url = "https://music.youtube.com/watch?v=abcdefghijk";
  for (const v of [
    url + "&list=PLabc",
    url + "&v=abcdefghijk",
    url + "#playlist",
    url.replace("music.", ""),
    url.replace("com", "com.evil"),
    url.replace("music.", "user@music."),
    url.replace("https", "http"),
    url.replace("watch", "live"),
    url + "z",
    "javascript:alert(1)",
    url + "&foo=1",
    "https://music.youtube.com/playlist?list=123",
  ])
    expect(parseSong(v)).toBeUndefined();
  expect(parseSong(url)).toBe("abcdefghijk");
  for (const data of [
    { categoryId: "22" },
    { isLive: true },
    { title: "A podcast episode" },
    { title: "24/7 Live radio" },
  ])
    expect(() => metadata(data)).toThrow();
  const e = {
    id: "s",
    seq: 1,
    kind: "musicState",
    at: 20000,
    own: true,
    data: { op: "select", v: 1, video: "abcdefghijk" },
  };
  const song = selection([e])!;
  const cmd = {
    ...e,
    kind: "music",
    id: "cmd",
    seq: 2,
    data: {
      v: 1,
      op: "command",
      track: "s",
      video: song.video,
      at: e.at,
      play: true,
      position: 1,
    },
  };
  const late = {
    ...cmd,
    seq: 3,
    id: "pause",
    data: { ...cmd.data, play: false },
  };
  const invalid = [-1, Infinity, NaN, {}, null, "1", 90000].map(
    (position, i) => ({
      ...cmd,
      id: "bad" + i,
      seq: 4 + i,
      data: { ...cmd.data, position },
    }),
  );
  const state = timeline(
    [
      late,
      cmd,
      late,
      ...invalid,
      { ...cmd, seq: 23, id: "expired", expires: 1 },
      { ...cmd, seq: 24, id: "other", data: { ...cmd.data, track: "unknown" } },
    ],
    song,
    e.at,
    initial(song),
  );
  expect(state.command.id).toBe("pause");
  expect(state.command.play).toBe(false);
});
test("independent consent, autoplay, late join, drift, pause and replacement", async ({
  relay,
}) => {
  const [a, b] = relay.pages;
  const ar = await fixturePlayer(a);
  const br = await fixturePlayer(b);
  await press(a, "Listen together");
  await share(a);
  await press(b, "Expand player");
  expect(ar).toEqual([]);
  expect(br).toEqual([]);
  await press(a, "Allow YouTube");
  await press(a, "Play together");
  await expect(a.getByText(/Playing ·/)).toBeVisible();
  expect(br).toEqual([]);
  await press(b, "Allow YouTube");
  await b.evaluate(() => ((window as any).block = true));
  await press(b, "Join playback");
  await expect(b.getByText(/Playback needs a tap/)).toBeVisible();
  await expect(a.getByText(/Partner needs to tap/).first()).toBeVisible();
  await b.evaluate(() => ((window as any).block = false));
  await press(b, "Join playback");
  await expect(a.getByText(/Partner · playing/).first()).toBeVisible();
  const late = await drift(a, b);
  await press(a, "Collapse player");
  const box = (await a.frameLocator("iframe").owner().boundingBox())!;
  expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(200);
  await b.getByLabel("Seek together").press("End");
  await b.getByLabel("Seek together").press("Home");
  await b.getByLabel("Seek together").press("PageUp");
  await expect.poll(() => reading(a)).toBeGreaterThan(20);
  const seek = await drift(a, b);
  await b.evaluate(() => {
    (window as any).deck.change(3);
  });
  await expect(b.getByText(/Buffering ·/)).toBeVisible();
  await b.evaluate(() => {
    const d = (window as any).deck;
    d.seekTo(12);
    d.change(1);
  });
  const corrected = await drift(a, b);
  console.log(
    "Fixture drift, milliseconds",
    ...[late, seek, corrected].map((x) => Math.round(x * 1000)),
  );
  await press(a, "Expand player");
  expect(await a.evaluate(() => (window as any).made)).toBe(1);
  await press(b, "Pause together");
  await expect(a.getByText(/Paused ·/)).toBeVisible();
  await share(b, true);
  for (const p of [a, b]) {
    await expect(p.locator("iframe")).toHaveCount(0);
    await expect(
      p.getByRole("button", { name: "Allow YouTube" }),
    ).toBeVisible();
  }
  await press(a, "Stop for both");
  await expect(b.getByRole("button", { name: "Allow YouTube" })).toHaveCount(0);
});
test("non-music, disabled embeds and recovery", async ({ relay }) => {
  const [a, b] = relay.pages;
  const ar = await fixturePlayer(a, "Tutorial on cooking");
  await fixturePlayer(b);
  await press(a, "Listen together");
  await share(a);
  await press(a, "Allow YouTube");
  await expect(a.getByRole("alert")).toContainText("non-music");
  expect(ar).toEqual(["/oembed"]);
  await press(b, "Expand player");
  await b.evaluate(() => ((window as any).denied = true));
  await press(b, "Allow YouTube");
  await expect(b.getByRole("alert")).toContainText("embedded playback");
  await b.evaluate(() => {
    Object.assign(window, { denied: false, live: true });
  });
  await press(b, "Retry player");
  await expect(b.getByRole("alert")).toContainText("Live streams");
  expect(relay.events.some((e) => (e.data as any).phase === "playing")).toBe(
    false,
  );
  await b.evaluate(() => ((window as any).live = false));
  await press(b, "Retry player");
  await press(b, "Play together");
  await expect(b.getByText(/Playing ·/)).toBeVisible();
});
test("interruptions, reconnect, local leave and unpair destroy playback", async ({
  relay,
}) => {
  const [a, b] = relay.pages;
  await Promise.all([fixturePlayer(a), fixturePlayer(b)]);
  await press(a, "Listen together");
  await share(a);
  await press(a, "Allow YouTube");
  await press(a, "Play together");
  await press(b, "Expand player");
  await press(b, "Allow YouTube");
  await press(b, "Join playback");
  await b.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("duet:call", { detail: { active: true } }),
    ),
  );
  await expect(b.locator("iframe")).toHaveCount(0);
  await b.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("duet:call", { detail: { active: false } }),
    ),
  );
  await expect(b.getByText(/Playing ·/)).toBeVisible();
  await drift(a, b);
  await a.evaluate(() => (window as any).connect(false));
  await expect(a.locator("iframe")).toHaveCount(0);
  await a.evaluate(() => (window as any).connect(true));
  await expect(a.getByText(/Playing ·/)).toBeVisible();
  await drift(a, b);
  await press(a, "Leave on this device");
  await expect(a.locator("iframe")).toHaveCount(0);
  await b.evaluate(() => (window as any).pairing(false));
  await expect(b.locator("iframe")).toHaveCount(0);
  for (const p of [a, b])
    expect(
      await p.evaluate(
        () => (window as any).made === (window as any).destroyed,
      ),
    ).toBe(true);
});

test("opt-in real YouTube Music embed", async ({ relay }) => {
  test.skip(
    !process.env.DUET_REAL_SONG,
    "Set DUET_REAL_SONG to a public YouTube Music link to allow real Google requests.",
  );
  const [a, b] = relay.pages;
  for (const p of [a, b])
    p.on("requestfailed", (r) => {
      const u = new URL(r.url());
      if (u.hostname === "www.youtube.com")
        console.log("YouTube", u.pathname, r.failure()?.errorText);
    });
  await press(a, "Listen together");
  await a
    .getByLabel("YouTube Music song link")
    .fill(process.env.DUET_REAL_SONG!);
  await press(a, "Share song");
  await press(b, "Expand player");
  for (const p of [a, b]) await press(p, "Allow YouTube");
  await expect(
    a.getByRole("button", { name: "Play together" }).last(),
  ).toBeVisible({ timeout: 22000 });
  await press(a, "Play together");
  await expect(a.getByText(/Playing ·/)).toBeVisible({ timeout: 15000 });
  await press(b, "Join playback");
  await expect(b.getByText(/Playing ·/)).toBeVisible({ timeout: 15000 });
  for (const p of [a, b])
    await expect
      .poll(
        async () => Number(await p.getByLabel("Seek together").inputValue()),
        { timeout: 15000 },
      )
      .toBeGreaterThan(2);
});

test("late join from a fresh acknowledgment after command expiry and ignore stale revisions", async ({
  relay,
}) => {
  const [a, b] = relay.pages;
  await fixturePlayer(b);
  await press(a, "Listen together");
  await share(a);
  const track = relay.events.find((e) => e.kind === "musicState")!.id;
  const cmd = {
    id: "playing",
    seq: 2,
    at: Date.now() + 5000 - 65000,
    play: true,
    position: 2,
  };
  const data = {
    op: "ack",
    v: 1,
    video: "12345678901",
    track,
    command: cmd,
    phase: "playing",
    at: Date.now() + 5000,
    position: 67,
  };
  await relay.add(true, "music", data, { seq: 4 });
  await relay.add(
    true,
    "music",
    { ...data, command: { ...cmd, seq: 1, id: "older", play: false } },
    { seq: 5 },
  );
  await press(b, "Expand player");
  await press(b, "Allow YouTube");
  await press(b, "Join playback");
  await expect.poll(() => reading(b)).toBeGreaterThan(66);
  await expect.poll(() => reading(b)).toBeLessThan(78);
  await relay.add(
    true,
    "music",
    {
      ...data,
      op: "command",
      play: false,
      position: 10,
      at: Date.now() + 5000,
    },
    { seq: 6 },
  );
  await expect(b.getByText(/Paused ·/)).toBeVisible();
  await expect.poll(() => reading(b)).toBeCloseTo(10, 1);
});

test("rapid pause behind an in-flight command, rejected send, and retry", async ({
  relay,
}) => {
  const [a] = relay.pages;
  await fixturePlayer(a);
  await press(a, "Listen together");
  await share(a);
  await press(a, "Allow YouTube");
  await a.evaluate(() => {
    const w = window as any;
    const send = w.sendEvent;
    w.sendEvent = async (kind: string, data: any) => {
      if (data.op === "command") {
        if (w.rejectControl) throw Error("Test disconnect");
        await new Promise((ok) => setTimeout(ok, 500));
      }
      return send(kind, data);
    };
  });
  await press(a, "Play together");
  await press(a, "Pause together");
  const commands = () =>
    relay.events
      .filter((e) => (e.data as any).op === "command")
      .map((e) => (e.data as any).play);
  await expect.poll(commands).toEqual([true, false]);
  await expect(a.getByText(/Paused ·/)).toBeVisible();
  await a.evaluate(() => ((window as any).rejectControl = true));
  await press(a, "Play together");
  await expect(a.getByRole("alert")).toContainText("didn’t sync");
  await a.evaluate(() => ((window as any).rejectControl = false));
  await press(a, "Play together");
  await expect.poll(commands).toEqual([true, false, true]);
  await expect(a.getByRole("alert")).toHaveCount(0);
});

test("player remains visible while scrolling, switching views and returning from another sheet", async ({
  relay,
}) => {
  const [a] = relay.pages;
  await fixturePlayer(a);
  await press(a, "Listen together");
  await share(a);
  await press(a, "Allow YouTube");
  await press(a, "Play together");
  await a.getByLabel("YouTube Music song link").focus();
  const visible = async () =>
    a.locator("iframe").evaluate((frame) => {
      const rect = frame.getBoundingClientRect();
      return (
        rect.top >= 0 &&
        rect.bottom <= innerHeight &&
        rect.width >= 200 &&
        rect.height >= 200 &&
        [rect.top + 1, rect.bottom - 1].every(
          (y) => document.elementFromPoint(rect.left + 20, y) === frame,
        )
      );
    });
  await expect.poll(visible).toBe(true);
  await a.locator("[data-listen]").evaluate((el) => (el.scrollTop = 0));
  await press(a, "Collapse player");
  await expect.poll(visible).toBe(true);
  await press(a, "Notes");
  await expect(a.locator("iframe")).toHaveCount(0);
  await press(a, "Close");
  await expect(a.getByText(/Playing ·/)).toBeVisible();
  await a.setViewportSize({ width: 740, height: 320 });
  await expect(a.locator("iframe")).toHaveCount(0);
  await a.setViewportSize({ width: 320, height: 660 });
  await expect(a.getByText(/Playing ·/)).toBeVisible();
  await expect.poll(visible).toBe(true);
});
