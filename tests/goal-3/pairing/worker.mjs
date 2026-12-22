// Optional release check. Install Miniflare outside the production dependency tree.
import { createRequire } from "node:module";
import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { Miniflare } = createRequire(
  resolve(process.argv[2] || "emulator.local", "package.json"),
)("miniflare");
const root = resolve(process.argv[3] || "worker.local");
const mf = new Miniflare({
  modules: true,
  scriptPath: resolve(root, "server/index.js"),
  compatibilityDate: "2025-09-01",
  d1Databases: ["DB"],
  host: "127.0.0.1",
  https: !!(process.env.DUET_WORKER_BROWSER || process.env.DUET_WORKER_CALLS),
  outboundService: () => new Response(null, { status: 403 }),
});
try {
  const db = await mf.getD1Database("DB");
  for (const sql of readdirSync(resolve(root, "drizzle"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    for (const part of readFileSync(
      resolve(root, "drizzle", sql),
      "utf8",
    ).split("--> statement-breakpoint")) {
      if (part.trim()) await db.prepare(part.trim()).run();
    }
    // Apply the additive chain to a populated database as an owner would.
    if (sql === "0000_pair.sql")
      await db.prepare("INSERT INTO duet_quota VALUES('prior',1,2,3)").run();
    if (sql === "0001_relay.sql") {
      await db
        .prepare(
          "INSERT INTO d3_pair(id,creator,ticket,first_name,deadline) VALUES('prior','a','b','c',1)",
        )
        .run();
      await db
        .prepare(
          "INSERT INTO d3_event VALUES('prior',1,'event',0,1,0,2,'stored')",
        )
        .run();
    }
  }
  assert.equal(
    (
      await db
        .prepare("SELECT creates FROM duet_quota WHERE bucket='prior'")
        .first()
    ).creates,
    3,
  );
  const counts = () =>
    db
      .prepare(
        "SELECT seq,event_count,event_bytes FROM d3_pair WHERE id='prior'",
      )
      .first();
  assert.deepEqual(await counts(), { seq: 1, event_count: 1, event_bytes: 6 });
  await db.prepare("DELETE FROM d3_event WHERE pair_id='prior'").run();
  assert.deepEqual(await counts(), { seq: 1, event_count: 0, event_bytes: 0 });
  await db.prepare("DELETE FROM d3_pair WHERE id='prior'").run();
  console.log(
    "PASS D1 upgrade preserves Stage 2 data, backfills budgets and maintains monotonic sequence numbers after cleanup.",
  );
  const origin = "https://duet.invalid";
  const request = (path, opts) => mf.dispatchFetch(origin + path, opts);
  const res = await request("/");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  const html = await res.text();
  assert(!/simulated|demo|Mira/.test(html));
  const js = html.match(/src="(\/assets\/[^"]+\.js)"/)[1];
  for (const asset of [
    js,
    html.match(/href="(\/assets\/[^"]+\.css)"/)[1],
    "/brand/duet-icon-512.png",
    "/patterns/stars-flowers.svg",
    "/manifest.webmanifest",
  ]) {
    const response = await request(asset);
    assert.equal(response.status, 200);
    assert((await response.arrayBuffer()).byteLength > 100);
  }
  assert.equal(
    (await request(js, { headers: { Range: "bytes=1-7" } })).status,
    206,
  );
  for (const path of [
    "/sunday.mp3",
    "/drizzle/0000_pair.sql",
    "/server/index.js",
    "/.openai/hosting.json",
    "/src/main.tsx",
    "/api/v3/unknown",
  ])
    assert.equal((await request(path)).status, 404);
  const pairId = randomUUID(),
    secret = () => randomBytes(32).toString("base64url"),
    a = secret(),
    b = secret(),
    ticket = secret(),
    name = randomBytes(52).toString("base64");
  async function call(op, pass, params = {}, status = 200) {
    const r = await request("/api/v3/" + op, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-duet-device": pass,
      },
      body: JSON.stringify({ pairId, ...params }),
    });
    assert.equal(r.status, status, op + " returned " + r.status);
    return r.json();
  }
  await call("create", a, { issued: Date.now(), name, ticket });
  await call("join", b, { ticket, name });
  await call("join", secret(), { ticket, name }, 410);
  const event = { box: name, event: randomUUID(), ttl: 0 };
  for (let i = 0; i < 2; i++)
    assert.equal((await call("send", a, event)).seq, 1);
  assert.equal((await call("sync", b, { after: 0 })).rows.length, 1);
  const file = randomUUID(),
    box = randomBytes(256 * 1024 + 28).toString("base64");
  await call("begin", a, {
    file,
    bytes: 256 * 1024,
    mime: "application/octet-stream",
  });
  await call("put", a, { file, part: 0, box });
  await call("finish", a, { file });
  assert((await call("get", b, { file, part: 0 })).box === box);
  await call("unpair", b);
  await call("sync", a, { after: 0 }, 401);
  for (const table of ["d3_pair", "d3_chunk", "d3_file", "d3_event"])
    assert.equal(
      (await db.prepare("SELECT count(*) AS n FROM " + table).first()).n,
      0,
    );
  console.log(
    "PASS Worker static files, byte ranges, isolated routes, D1 migrations, device auth, event replay, file round trip and cascading revocation.",
  );
  if (process.env.DUET_WORKER_BROWSER) {
    const { checkBrowser } = await import("./worker-browser.mjs");
    await checkBrowser((await mf.ready).href);
  }
  if (process.env.DUET_WORKER_CALLS) {
    const { checkCall } = await import("./worker-browser.mjs");
    await checkCall((await mf.ready).href);
  }
} finally {
  await mf.dispose();
}
