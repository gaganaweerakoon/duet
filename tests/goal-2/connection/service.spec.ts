import { test as base, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { gzipSync } from "node:zlib";
import { createSignaling } from "../../../server/signaling.mjs";

type Service = {
  origin: string;
  advance: (ms: number) => void;
  post: (
    action: string,
    body: unknown,
    overrides?: RequestInit,
  ) => Promise<Response>;
};

// Give each test its own in-memory service on an ephemeral loopback port.
// Only the clock and room capacity differ from the production middleware.
const test = base.extend<{ service: Service }>({
  service: async ({}, use) => {
    let now = Date.now();
    const api = createSignaling({ origin: "", now: () => now, capacity: 2 });
    const server = createServer((req, res) =>
      api.middleware(req, res, () => res.writeHead(404).end()),
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Missing test port");
    const origin = "http://127.0.0.1:" + address.port;
    async function post(
      action: string,
      data: unknown,
      overrides?: RequestInit,
    ) {
      const res = await fetch(origin + "/api/pair/" + action, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify(data),
        ...overrides,
      });
      expect(res.headers.get("cache-control")).toBe("no-store");
      if (!res.ok)
        expect(await res.json()).toEqual({ error: "Request rejected" });
      return res;
    }
    try {
      await use({
        origin,
        post,
        advance: (ms) => {
          now += ms;
        },
      });
    } finally {
      api.close();
      server.close();
      server.closeAllConnections();
    }
  },
});

// Use actual browser descriptions for positive protocol operations.
test("a single claimant can answer and only the creator can read it once", async ({
  service: { post, advance },
  page,
  browser,
  baseURL,
}) => {
  const second = await browser.newPage({ baseURL });
  try {
    for (const p of [page, second]) {
      await p.goto("/");
      await p.getByRole("button", { name: "Menu", exact: true }).click();
      await p.getByRole("button", { name: "Live chat", exact: true }).click();
    }
    await page
      .getByRole("button", { name: "Create invite", exact: true })
      .click();
    const offer = await page.getByLabel("Your code").inputValue();
    const created = await post("create", { offer });
    expect(created.status).toBe(200);
    const { invite, creator } = await created.json();
    expect(/^Duet2\.[\w-]{32}$/.test(invite)).toBe(true);
    expect(/^[\w-]{43}$/.test(creator)).toBe(true);
    const pending = await post("poll", { creator });
    expect(await pending.json()).toMatchObject({ pending: "join" });
    expect((await post("poll", { creator })).status).toBe(429);
    const race = await Promise.all(
      Array.from({ length: 5 }, () => post("join", { invite })),
    );
    expect(race.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
    const claimed = await race.find((r) => r.ok)!.json();
    expect(Object.keys(claimed).sort()).toEqual([
      "joiner",
      "offer",
      "remaining",
    ]);
    expect(claimed.offer === offer && claimed.joiner !== creator).toBe(true);
    const { joiner } = claimed;
    await second.getByRole("button", { name: "Join with code" }).click();
    await second.getByLabel("Invite code").fill(claimed.offer);
    await second.getByRole("button", { name: "Create answer" }).click();
    const answer = await second.getByLabel("Your code").inputValue();
    const mismatch = answer.replace(answer.split(".")[2], randomUUID());
    expect((await post("answer", { joiner, answer: mismatch })).status).toBe(
      400,
    );
    expect((await post("answer", { joiner, answer: offer })).status).toBe(400);
    expect((await post("answer", { joiner: creator, answer })).status).toBe(
      410,
    );
    expect((await post("answer", { joiner, answer })).status).toBe(200);
    expect((await post("answer", { joiner, answer })).status).toBe(409);
    for (const other of [joiner, invite, "", "x".repeat(43)])
      expect([403, 410]).toContain(
        (await post("poll", { creator: other })).status,
      );
    advance(1000);
    const reads = await Promise.all([
      post("poll", { creator }),
      post("poll", { creator }),
    ]);
    expect(reads.map((r) => r.status).sort()).toEqual([200, 410]);
    expect((await reads.find((r) => r.ok)!.json()).answer === answer).toBe(
      true,
    );
    expect((await post("join", { invite })).status).toBe(410);
    expect((await post("answer", { joiner, answer })).status).toBe(410);
  } finally {
    await second.close();
  }
});

test("rooms expire at the original deadline and cancellation frees capacity for either endpoint", async ({
  service: { post, advance },
  page,
}) => {
  await page.goto("/");
  for (const name of ["Menu", "Live chat", "Create invite"])
    await page.getByRole("button", { name, exact: true }).click();
  const offer = await page.getByLabel("Your code").inputValue();
  const make = async () => (await post("create", { offer })).json();
  const first = await make(),
    unclaimed = await make();
  expect((await post("create", { offer })).status).toBe(503);
  expect(
    first.invite !== unclaimed.invite && first.creator !== unclaimed.creator,
  ).toBe(true);
  expect(first.remaining).toBeLessThanOrEqual(300000);
  advance(first.remaining - 1);
  const late = await post("join", { invite: first.invite });
  expect((await late.json()).remaining).toBe(1);
  advance(1);
  expect((await post("join", { invite: unclaimed.invite })).status).toBe(410);
  expect((await post("poll", { creator: first.creator })).status).toBe(410);
  for (const side of ["creator", "joiner"]) {
    const { invite, creator } = await make();
    const { joiner } = await (await post("join", { invite })).json();
    expect((await post("cancel", { capability: invite })).status).toBe(403);
    const capability = side === "creator" ? creator : joiner;
    expect((await post("cancel", { capability })).ok).toBe(true);
    expect((await post("cancel", { capability })).ok).toBe(true);
    expect((await post("poll", { creator })).status).toBe(410);
    expect((await post("join", { invite })).status).toBe(410);
  }
  expect((await post("create", { offer })).ok).toBe(true);
});

test("invalid origins, oversized and malformed data fail closed, and limits reset", async ({
  service: { origin, post, advance },
}) => {
  const health = await fetch(origin + "/api/pair/health");
  expect(await health.json()).toEqual({ ok: true });
  for (const bad of [
    "null",
    "https://invalid.example",
    origin + ".example",
    "",
  ]) {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (bad) headers.origin = bad;
    expect((await post("poll", { creator: "" }, { headers })).status).toBe(403);
  }
  expect(
    (
      await post(
        "poll",
        {},
        { headers: { origin, "sec-fetch-site": "cross-site" } },
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await post(
        "join",
        {},
        { headers: { origin, "content-type": "text/plain" } },
      )
    ).status,
  ).toBe(415);
  expect((await post("poll?unexpected", {})).status).toBe(404);
  expect((await post("create", { offer: "x".repeat(33000) })).status).toBe(413);
  expect((await post("join", {}, { body: "{" })).status).toBe(400);
  for (const data of [
    null,
    [],
    { invite: 1 },
    { invite: "short" },
    { invite: "x", extra: 1 },
  ])
    expect((await post("join", data)).status).toBe(400);
  for (const payload of [
    "bad",
    gzipSync("wrong").toString("base64"),
    gzipSync("x".repeat(65000)).toString("base64"),
  ]) {
    expect(
      (
        await post("create", {
          offer: "Duet1.offer." + randomUUID() + "." + payload,
        })
      ).status,
    ).toBe(400);
  }
  for (let i = 0; i < 8; i++)
    expect((await post("create", {})).status).toBe(400);
  expect((await post("create", {})).status).toBe(429);
  advance(60000);
  expect((await post("create", {})).status).toBe(400);
});

test("all requests share a bounded per-minute budget", async ({
  service: { origin, advance },
}) => {
  const health = async () => {
    const r = await fetch(origin + "/api/pair/health");
    await r.arrayBuffer();
    return r.status;
  };
  for (let i = 0; i < 180; i++) expect(await health()).toBe(200);
  expect(await health()).toBe(429);
  advance(60000);
  expect(await health()).toBe(200);
});
