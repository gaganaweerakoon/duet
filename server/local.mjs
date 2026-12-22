import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { Readable } from "node:stream";
import { relay } from "./relay.mjs";
import { trustedOrigin, validHost } from "./signaling.mjs";

// Keep the persistent store outside static roots. The same statements and
// migration run on D1. Synchronous batches are atomic in this process.
export function database(path = ":memory:") {
  if (path !== ":memory:")
    mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
  const sql = new DatabaseSync(path);
  sql.exec(
    "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;",
  );
  sql.exec(
    readFileSync(new URL("../drizzle/0001_relay.sql", import.meta.url), "utf8"),
  );
  sql.exec("BEGIN IMMEDIATE");
  try {
    if (
      !sql
        .prepare(
          "SELECT 1 FROM pragma_table_info('d3_pair') WHERE name='event_count'",
        )
        .get()
    ) {
      sql.exec(
        readFileSync(
          new URL("../drizzle/0002_event_budget.sql", import.meta.url),
          "utf8",
        ),
      );
    }
    sql.exec("COMMIT");
  } catch (error) {
    sql.exec("ROLLBACK");
    sql.close();
    throw error;
  }
  return {
    sql,
    prepare(text) {
      const s = sql.prepare(text);
      return {
        bind(...args) {
          return {
            first: () => s.get(...args),
            run: () => ({ meta: s.run(...args) }),
            all: () => ({ results: s.all(...args) }),
          };
        },
      };
    },
    batch(queries) {
      sql.exec("BEGIN IMMEDIATE");
      try {
        const r = queries.map((q) => q.run());
        sql.exec("COMMIT");
        return r;
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
export function createRelay() {
  const trusted = trustedOrigin(process.env.DUET_ORIGIN);
  let db;
  return {
    async middleware(req, res, next) {
      if (!req.url?.startsWith("/api/v3/")) return next();
      try {
        if (!validHost(req, trusted)) return res.writeHead(403).end();
        if (req.method !== "POST") return res.writeHead(405).end();
        const origin = trusted?.origin ?? "http://" + req.headers.host;
        const headers = new Headers();
        for (const name of [
          "origin",
          "sec-fetch-site",
          "content-length",
          "content-encoding",
          "content-type",
          "x-duet-device",
        ])
          if (req.headers[name]) headers.set(name, req.headers[name]);
        headers.set("cf-connecting-ip", req.socket.remoteAddress || "loopback");
        const request = new Request(origin + req.url, {
          method: "POST",
          headers,
          body: Readable.toWeb(req),
          duplex: "half",
        });
        db ??= database(
          process.env.DUET_DB || resolve(homedir(), ".duet", "pairs.sqlite"),
        );
        const response = await relay(request, db, Date.now(), process.env);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      } catch {
        if (!res.headersSent) res.writeHead(503);
        res.end();
      }
    },
    close() {
      db?.sql.close();
      db = undefined;
    },
  };
}
