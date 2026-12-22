import { test, expect } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { database } from "../../../server/local.mjs";
import { relay } from "../../../server/relay.mjs";
const secret = () => randomBytes(32).toString("base64url");
const envelope = () => randomBytes(56).toString("base64");
function service(env = {}) {
  const db = database();
  const a = secret(),
    b = secret(),
    c = secret(),
    ticket = secret(),
    pairId = randomUUID(),
    issued = Date.now();
  let now = issued;
  async function post(
    op: string,
    key: string,
    params: Record<string, unknown> = {},
    origin = "https://test.invalid",
  ) {
    const response = await relay(
      new Request("https://test.invalid/api/v3/" + op, {
        method: "POST",
        headers: {
          "X-Duet-Device": key,
          origin,
          "Content-Type": "application/json",
          "CF-Connecting-IP": pairId,
        },
        body: JSON.stringify({ pairId, ...params }),
      }),
      db,
      now,
      env,
    );
    return { code: response.status, ...(await response.json()) };
  }
  const create = () => post("create", a, { ticket, name: envelope(), issued });
  const join = (key = b) => post("join", key, { ticket, name: envelope() });
  return {
    a,
    b,
    c,
    pairId,
    db,
    post,
    create,
    join,
    tick: (ms: number) => (now += ms),
  };
}
test("atomic claim, idempotent retries, device isolation and revocation", async () => {
  const { a, b, c, post, create, join, db } = service();
  try {
    expect((await create()).code).toBe(200);
    expect((await create()).code).toBe(200);
    const result = await Promise.all([join(b), join(c)]);
    expect(result.map((x) => x.code).sort()).toEqual([200, 410]);
    const [member, third] = result[0].code === 200 ? [b, c] : [c, b];
    expect((await join(member)).code).toBe(200);
    expect((await join(third)).code).toBe(410);
    const packet = { event: randomUUID(), box: envelope(), ttl: 0 };
    expect((await post("send", third, packet)).code).toBe(401);
    expect((await post("sync", third, { after: 0 })).code).toBe(401);
    expect((await post("unpair", third)).code).toBe(401);
    expect((await post("unpair", a, {}, "https://other.invalid")).code).toBe(
      403,
    );
    for (let i = 0; i < 2; i++)
      expect((await post("send", a, packet)).seq).toBe(1);
    expect((await post("send", member, packet)).code).toBe(409);
    expect(
      (await post("send", member, { ...packet, event: randomUUID() })).seq,
    ).toBe(2);
    expect(
      (await post("sync", member, { after: 0 })).rows.map((r: any) => r.seq),
    ).toEqual([1, 2]);
    expect((await post("unpair", member)).revoked).toBe(true);
    expect((await post("sync", a, { after: 0 })).code).toBe(401);
    expect((await create()).code).toBe(409);
    expect(db.sql.prepare("SELECT count(*) AS n FROM d3_event").get().n).toBe(
      0,
    );
  } finally {
    db.sql.close();
  }
});
test("expiration, cancellation, single use and creation limit", async () => {
  const { a, create, join, tick, db, post } = service();
  try {
    await create();
    tick(300001);
    expect((await join()).code).toBe(410);
    expect((await post("sync", a, { after: 0 })).code).toBe(410);
    expect((await create()).code).toBe(409);
    expect((await join()).code).toBe(410);
    for (let i = 1; i < 12; i++) await create();
    expect((await create()).code).toBe(429);
    expect((await post("unpair", a)).code).toBe(401);
    const other = service();
    try {
      await other.create();
      expect((await other.post("unpair", other.a)).code).toBe(200);
      expect((await other.join()).code).toBe(410);
      expect((await other.create()).code).toBe(409);
    } finally {
      other.db.sql.close();
    }
    expect((await join()).code).toBe(410);
  } finally {
    db.sql.close();
  }
});

test("bounded incremental sync, live expiry and monotonic ordering after cleanup", async () => {
  const { a, b, db, create, join, post, tick } = service();
  try {
    await create();
    await join();
    const add = (i: number) =>
      post("send", i % 2 ? a : b, {
        event: randomUUID(),
        ttl: i === 0 ? 7 : 0,
        box: envelope(),
      });
    const batch = await Promise.all(
      Array.from({ length: 28 }, (_, i) => add(i)),
    );
    expect(new Set(batch.map((e) => e.seq)).size).toBe(28);
    const page1 = await post("sync", a, { after: 0 });
    expect(page1.more).toBe(true);
    expect(page1.rows).toHaveLength(20);
    const page2 = await post("sync", b, { after: page1.rows.at(-1).seq });
    expect(page2.rows).toHaveLength(8);
    expect(page2.more).toBe(false);
    tick(7001);
    expect(
      (await post("sync", b, { after: 0 })).rows.every((r: any) => !r.ttl),
    ).toBe(true);
    tick(91 * 86400000);
    expect((await post("sync", b, { after: 0 })).rows).toHaveLength(0);
    expect((await add(29)).seq).toBe(29);
  } finally {
    db.sql.close();
  }
});
test("file refusal, incomplete uploads, quota, read access and deletion", async () => {
  const { a, b, c, db, create, join, post, tick } = service();
  try {
    await create();
    await join();
    const file = randomUUID(),
      mime = "image/webp",
      bytes = 32,
      box = randomBytes(bytes + 28).toString("base64");
    const data = { file, bytes, mime };
    expect((await post("begin", a, { ...data, mime: "text/html" })).code).toBe(
      415,
    );
    expect((await post("begin", a, { ...data, bytes: 16777217 })).code).toBe(
      413,
    );
    expect((await post("begin", a, data)).parts).toBe(1);
    expect((await post("finish", a, { file })).code).toBe(409);
    expect((await post("meta", b, { file })).code).toBe(404);
    expect((await post("put", b, { file, part: 0, box })).code).toBe(403);
    expect(
      (await post("put", a, { file, part: 0, box: envelope() })).code,
    ).toBe(413);
    for (let i = 0; i < 2; i++)
      expect((await post("put", a, { file, part: 0, box })).code).toBe(200);
    expect((await post("finish", a, { file })).complete).toBe(true);
    expect((await post("get", c, { file, part: 0 })).code).toBe(401);
    expect((await post("get", b, { file, part: 0 })).box === box).toBe(true);
    expect((await post("remove", b, { file })).code).toBe(403);
    await post("remove", a, { file });
    expect((await post("get", a, { file, part: 0 })).code).toBe(404);
    for (let i = 0; i < 4; i++)
      expect(
        (await post("begin", a, { file: randomUUID(), mime, bytes: 16777216 }))
          .code,
      ).toBe(200);
    expect((await post("begin", a, data)).code).toBe(507);
    tick(31 * 60 * 1000);
    await post("sync", a, { after: 0 });
    expect((await post("begin", a, data)).code).toBe(200);
  } finally {
    db.sql.close();
  }
});

test("call access requires a paired device and returns only expiring TURN credentials", async () => {
  const shared = secret();
  const { a, b, c, create, join, post, db } = service({
    DUET_TURN_URLS: "turns:relay.invalid:5349?transport=tcp",
    DUET_TURN_SECRET: shared,
  });
  try {
    await create();
    expect((await post("ice", a)).code).toBe(409);
    await join();
    expect((await post("ice", c)).code).toBe(401);
    const result = await post("ice", b);
    expect(result.servers.length).toBe(2);
    const entry = result.servers[1];
    expect(Number(entry.username.split(":")[0])).toBe(
      Math.floor(result.now / 1000) + 600,
    );
    expect(JSON.stringify(result).includes(shared)).toBe(false);
    const { createHmac } = await import("node:crypto");
    expect(
      entry.credential ===
        createHmac("sha1", shared).update(entry.username).digest("base64"),
    ).toBe(true);
    await post("unpair", a);
    expect((await post("ice", b)).code).toBe(401);
  } finally {
    db.sql.close();
  }
});
