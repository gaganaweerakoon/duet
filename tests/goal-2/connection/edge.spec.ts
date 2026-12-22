import { test, expect } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { pair } from "../../../server/edge.mjs";
import { tap, enter, device, create, paste, connected, send } from "./devices";

// Exercise the Sites handler and its migration with SQLite and real browser SDP.
function database() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("drizzle/0000_pair.sql", "utf8"));
  const db = {
    prepare(text: string) {
      const statement = sql.prepare(text);
      return {
        bind(...values: (string | number)[]) {
          return {
            first: () => statement.get(...values),
            run: () => ({ meta: statement.run(...values) }),
          };
        },
      };
    },
    batch(queries: { run: () => unknown }[]) {
      return queries.map((q) => q.run());
    },
  };
  return { sql, db };
}

test("Sites quick invite connects once and the Worker does not retain the exchange", async ({
  page: a,
  browser,
  baseURL,
}) => {
  const b = await device(browser, baseURL);
  const { sql, db } = database();
  const claim = (invite: string, now = Date.now()) =>
    pair(
      new Request(baseURL + "/api/pair/join", {
        method: "POST",
        headers: { origin: baseURL!, "content-type": "application/json" },
        body: JSON.stringify({ invite }),
      }),
      db,
      now,
    );
  try {
    for (const p of [a, b])
      await p.route("**/api/pair/**", async (route) => {
        const r = route.request();
        const res = await pair(
          new Request(r.url(), {
            method: r.method(),
            headers: await r.allHeaders(),
            body: r.postData(),
          }),
          db,
        );
        await route.fulfill({
          status: res.status,
          headers: Object.fromEntries(res.headers),
          body: await res.text(),
        });
      });
    await Promise.all([enter(a), enter(b)]);
    const invite = await create(a);
    const stored = JSON.stringify(sql.prepare("SELECT * FROM duet_pair").all());
    expect(stored).not.toContain(invite);
    expect(stored).not.toContain("Duet1.");
    expect((await claim(invite, Date.now() + 151000)).status).toBe(410);
    await paste(b, invite);
    await tap(b, "Join");
    await connected(a, b);
    await expect(b.getByRole("log")).toHaveCSS(
      "background-image",
      /stars-flowers\.svg/,
    );
    await send(a, b, "Private test");
    expect((await claim(invite)).status).toBe(410);
    expect(sql.prepare("SELECT * FROM duet_pair").all()).toHaveLength(0);
    await a.getByLabel("Live message", { exact: true }).fill("/kiss");
    await tap(a, "Send live message");
    await expect(b.getByLabel("Kisses", { exact: true })).toBeVisible();
    for (const p of [a, b])
      await expect(p.getByRole("log")).not.toContainText("/kiss");
  } finally {
    await b.close();
    sql.close();
  }
});
