import { test, expect } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { database } from "../../../server/local.mjs";
import { relay } from "../../../server/relay.mjs";
const secret = () => randomBytes(32).toString("base64url");
const envelope = () => randomBytes(56).toString("base64");
function service() {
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
    for (let i = 0; i < 12; i++) await create();
    expect((await create()).code).toBe(429);
    expect((await post("unpair", a)).code).toBe(200);
    expect((await join()).code).toBe(410);
  } finally {
    db.sql.close();
  }
});
