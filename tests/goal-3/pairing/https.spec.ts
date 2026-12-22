import { test, expect, type Page } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:https";
import { request, createServer as httpServer } from "node:http";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { buildSync } from "esbuild";
import { DatabaseSync } from "node:sqlite";

// Two loopback-only CONNECT gateways simulate independent egress paths.
// The target is pinned to this test's TLS listener, never supplied by the client.
async function gateway(origin: string, source: string) {
  const target = new URL(origin);
  const server = httpServer((_, res) => res.writeHead(403).end());
  const tunnels = new Set<Socket>();
  server.on("connect", (req, client, head) => {
    if (req.url !== target.host) return client.destroy();
    const upstream = connect(
      {
        host: "127.0.0.1",
        port: Number(target.port),
        localAddress: source,
      },
      () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        client.pipe(upstream).pipe(client);
      },
    );
    tunnels.add(upstream);
    client.on("error", () => upstream.destroy());
    client.on("close", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
    upstream.on("close", () => {
      tunnels.delete(upstream);
      client.destroy();
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    proxy: {
      server: "http://127.0.0.1:" + (server.address() as { port: number }).port,
      bypass: "<-loopback>",
    },
    switchTo(address: string) {
      source = address;
      for (const tunnel of tunnels) tunnel.destroy();
    },
    close() {
      for (const tunnel of tunnels) tunnel.destroy();
      server.close();
      server.closeAllConnections();
    },
  };
}

async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "duet-tls-"));
  const key = join(dir, "key.pem"),
    cert = join(dir, "cert.pem"),
    db = join(dir, "pairs.sqlite");
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  const script = buildSync({
    entryPoints: ["tests/goal-3/pairing/probe.ts"],
    bundle: true,
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  }).outputFiles[0].text;
  let backend = 0,
    drop = "",
    drops = 0;
  const paths: string[] = [];
  const routes = new Set<string>();
  const tls = createServer(
    { key: readFileSync(key), cert: readFileSync(cert) },
    (req, res) => {
      if (req.url === "/") {
        res.writeHead(200, { "content-type": "text/html" });
        return res.end(
          '<!doctype html><body><script src="/probe.js"></script>',
        );
      }
      if (req.url === "/probe.js") {
        res.writeHead(200, { "content-type": "application/javascript" });
        return res.end(script);
      }
      if (!req.url?.startsWith("/api/v3/")) return res.writeHead(404).end();
      paths.push(req.url);
      routes.add(req.socket.remoteAddress + req.url);
      const proxy = request(
        {
          hostname: "127.0.0.1",
          port: backend,
          headers: req.headers,
          method: req.method,
          path: req.url,
        },
        (reply) => {
          if (
            drop &&
            req.url === "/api/v3/" + drop &&
            reply.statusCode === 200
          ) {
            drop = "";
            drops++;
            reply.resume();
            return res.destroy();
          }
          res.writeHead(reply.statusCode!, reply.headers);
          reply.pipe(res);
        },
      );
      proxy.on("error", () => res.destroy());
      req.pipe(proxy);
    },
  );
  tls.listen(0, "127.0.0.1");
  await once(tls, "listening");
  const origin =
    "https://127.0.0.1:" + (tls.address() as { port: number }).port;
  async function launch() {
    const child = spawn(process.execPath, ["server/start.mjs"], {
      env: { ...process.env, DUET_PORT: "0", DUET_ORIGIN: origin, DUET_DB: db },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const exited = once(child, "exit");
    const [line] = await Promise.race([once(child.stdout, "data"), exited]);
    backend = Number(String(line).match(/loopback port (\d+)/)?.[1]);
    if (!backend) throw Error("Node backend did not start");
    return async () => {
      child.kill();
      await exited;
    };
  }
  let stop = await launch();
  return {
    origin,
    db,
    paths,
    routes,
    drop: (op: string) => (drop = op),
    drops: () => drops,
    restart: async () => {
      await stop();
      stop = await launch();
    },
    close: async () => {
      tls.close();
      tls.closeAllConnections();
      await stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
const state = (p: Page, status: string) =>
  expect
    .poll(() => p.evaluate(() => window.probe?.status), { timeout: 15000 })
    .toBe(status);
const has = (p: Page, kind: string) =>
  p.evaluate(
    (k) =>
      window.probe.events.filter((e) => e.kind === k && !e.pending && !e.failed)
        .length,
    kind,
  );
test("real HTTPS through Node with WebRTC absent, restart, lost ACKs, offline recovery and revocation", async ({
  browser,
}) => {
  test.setTimeout(120000);
  const host = await fixture();
  const links = await Promise.all(
    ["127.1.0.2", "127.2.0.2"].map((address) => gateway(host.origin, address)),
  );
  const pages: Page[] = [];
  try {
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext({
        ignoreHTTPSErrors: true,
        proxy: links[i]?.proxy,
        isMobile: true,
        hasTouch: true,
        viewport: { width: 360, height: 800 },
      });
      const p = await ctx.newPage();
      pages.push(p);
      await ctx.addInitScript(() =>
        Object.defineProperty(window, "RTCPeerConnection", {
          value: undefined,
        }),
      );
      await p.goto(host.origin);
      await state(p, "new");
      expect(
        await p.evaluate(
          () => isSecureContext && typeof RTCPeerConnection === "undefined",
        ),
      ).toBe(true);
    }
    const [a, b, c] = pages;
    host.drop("create");
    await a.evaluate(() => window.probe.create("Tester A"));
    await a.waitForFunction(() => !!window.probe.invite);
    const invitation = await a.evaluate(() => window.probe.invite);
    host.drop("join");
    await b.evaluate((code) => window.probe.join("Tester B", code), invitation);
    await Promise.all([state(a, "paired"), state(b, "paired")]);
    const verification = await a.evaluate(() => window.probe.verification);
    expect(
      !!verification &&
        verification === (await b.evaluate(() => window.probe.verification)),
    ).toBe(true);
    await c.evaluate((code) => window.probe.join("Tester C", code), invitation);
    await state(c, "new");
    expect(await c.evaluate(() => !!window.probe.error)).toBe(true);
    host.drop("send");
    await a.evaluate(() =>
      window.probe.send("message", { text: "private fixture" }),
    );
    await expect.poll(() => has(a, "message"), { timeout: 15000 }).toBe(1);
    await expect.poll(() => has(b, "message"), { timeout: 15000 }).toBe(1);
    expect(host.drops()).toBe(3);
    const ref = await a.evaluate(async () => {
      const bytes = new Uint8Array(600123);
      bytes.fill(91);
      bytes[566111] = 123;
      return window.probe.upload(
        new Blob([bytes], { type: "application/octet-stream" }),
      );
    });
    await b.evaluate(() =>
      window.probe.send("note", { body: "second fixture" }),
    );
    await b.evaluate(() => window.probe.send("music", { action: "play" }));
    await expect.poll(() => has(a, "music"), { timeout: 12000 }).toBe(1);
    await host.restart();
    await Promise.all([a.reload(), b.reload()]);
    for (const p of [a, b]) {
      await state(p, "paired");
      await expect.poll(() => has(p, "note")).toBe(1);
      expect(await has(p, "message")).toBe(1);
    }
    expect(
      await b.evaluate(async (id) => {
        const data = new Uint8Array(
          await (await window.probe.download(id)).arrayBuffer(),
        );
        return (
          data.length === 600123 &&
          data.every((v, i) => v === (i === 566111 ? 123 : 91))
        );
      }, ref),
    ).toBe(true);
    await a.waitForFunction(() => window.probe.connected);
    expect(await has(a, "music")).toBe(0);
    const db = new DatabaseSync(host.db, { readOnly: true });
    const content =
      JSON.stringify(db.prepare("SELECT * FROM d3_pair").all()) +
      JSON.stringify(db.prepare("SELECT * FROM d3_event").all());
    expect(
      [
        "Tester A",
        "Tester B",
        invitation,
        "private fixture",
        "second fixture",
      ].some((x) => content.includes(x)),
    ).toBe(false);
    // Check decoded storage too. A base64 transport encoding alone must
    // never satisfy a plaintext search, including the protected file body.
    const chunks = db.prepare("SELECT body FROM d3_chunk").all();
    expect(chunks.length).toBe(3);
    for (const row of chunks)
      expect(
        Buffer.from(String(row.body), "base64").includes(Buffer.alloc(64, 91)),
      ).toBe(false);
    const events = db.prepare("SELECT body FROM d3_event WHERE ttl = 0").all();
    expect(events.length).toBe(2);
    for (const row of events) {
      const bytes = Buffer.from(String(row.body), "base64");
      expect(
        bytes.includes("private fixture") || bytes.includes("second fixture"),
      ).toBe(false);
    }
    db.close();
    await b.context().setOffline(true);
    await b.evaluate(() =>
      window.probe.send("message", { text: "queued fixture" }),
    );
    // Close the tab *before* it can dispatch. Reopen on the same device.
    const returning = await b.context().newPage();
    await b.close();
    links[1].switchTo("127.3.0.2");
    pages.push(returning);
    await returning.context().setOffline(false);
    await returning.goto(host.origin);
    await state(returning, "paired");
    await expect.poll(() => has(a, "message"), { timeout: 15000 }).toBe(2);
    for (const [source, operations] of [
      ["127.1.0.2", ["create", "send", "put"]],
      ["127.2.0.2", ["join", "send", "get"]],
      ["127.3.0.2", ["sync", "send"]],
    ] as const)
      for (const op of operations) {
        expect(host.routes).toContain(source + "/api/v3/" + op);
      }
    await returning.context().setOffline(true);
    await a.context().setOffline(true);
    await returning.evaluate(() =>
      window.probe.send("message", { text: "must not leave" }),
    );
    await a.evaluate(() => window.probe.unpair());
    expect(await a.evaluate(() => window.probe.unpairPending)).toBe(true);
    await a.context().setOffline(false);
    await state(a, "new");
    const sent = host.paths.filter((p) => p.endsWith("/send")).length;
    await returning.context().setOffline(false);
    await state(returning, "new");
    expect(host.paths.filter((p) => p.endsWith("/send")).length).toBe(sent);
    await returning.evaluate(() => window.probe.create("New start"));
    const code = await returning.evaluate(() => window.probe.invite);
    await a.evaluate((value) => window.probe.join("Other", value), code);
    for (const p of [a, returning]) {
      await state(p, "paired");
      expect(await p.evaluate(() => window.probe.events.length)).toBe(0);
    }
    expect(
      await a.evaluate(
        (id) =>
          window.probe.download(id).then(
            () => false,
            () => true,
          ),
        ref,
      ),
    ).toBe(true);
    // Out-of-space while caching an inbound page must not lose the page
    // or move the durable cursor past it. Local credentials remain usable.
    await a.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "session" && typeof args[1] === "number")
          throw new DOMException("No space", "QuotaExceededError");
        return put.apply(this, args);
      };
    });
    await returning.evaluate(() =>
      window.probe.send("notes", {
        v: 1,
        kind: "create",
        text: "Local recovery",
      }),
    );
    await expect.poll(() => has(a, "notes"), { timeout: 15000 }).toBe(1);
    expect(await a.evaluate(() => window.probe.error.includes("cache"))).toBe(
      true,
    );
    await a.reload();
    await state(a, "paired");
    await expect.poll(() => has(a, "notes"), { timeout: 15000 }).toBe(1);
    expect(await a.evaluate(() => window.probe.error)).toBe("");
    await returning.evaluate(() => window.probe.unpair());
    await state(a, "new");
    for (const p of [a, returning]) {
      await state(p, "new");
      const count = await p.evaluate(
        async () =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open("duet-relay-v3");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const rows = db
                .transaction("session")
                .objectStore("session")
                .count();
              rows.onsuccess = () => {
                db.close();
                resolve(rows.result);
              };
              rows.onerror = () => reject(rows.error);
            };
          }),
      );
      expect(count).toBe(0);
    }
    expect(host.paths.every((path) => /^\/api\/v3\/[a-z]+$/.test(path))).toBe(
      true,
    );
  } finally {
    await Promise.all(
      [...new Set(pages.map((p) => p.context()))].map((c) => c.close()),
    );
    links.forEach((link) => link.close());
    await host.close();
  }
});

test("a send ACK survives restart before echo without skipping an earlier peer update", async ({
  browser,
}) => {
  test.setTimeout(45000);
  const host = await fixture();
  const [a, b] = await Promise.all(
    [1, 2].map(() => browser.newPage({ ignoreHTTPSErrors: true })),
  );
  try {
    for (const p of [a, b]) {
      await p.goto(host.origin);
      await state(p, "new");
    }
    await a.evaluate(() => window.probe.create("Alpha"));
    await a.waitForFunction(() => !!window.probe.invite);
    await b.evaluate(
      (code) => window.probe.join("Beta", code),
      await a.evaluate(() => window.probe.invite),
    );
    for (const p of [a, b]) await state(p, "paired");
    // Insert the peer row after A revalidates, before A reaches the server.
    // Keep A from reading its echo, including on a fresh app load.
    let blocked = false;
    await a.route("**/api/v3/sync", (route) =>
      blocked ? route.abort() : route.continue(),
    );
    await a.route(
      "**/api/v3/send",
      async (route) => {
        blocked = true;
        await b.evaluate(() => window.probe.send("note", { text: "between" }));
        await expect.poll(() => has(b, "note")).toBe(1);
        await route.continue();
      },
      { times: 1 },
    );
    await a.evaluate(() =>
      window.probe.send("message", { text: "acknowledged" }),
    );
    await expect.poll(() => has(a, "message"), { timeout: 10000 }).toBe(1);
    await a.reload();
    await state(a, "paired");
    expect(await has(a, "note")).toBe(0);
    expect(await has(a, "message")).toBe(1);
    blocked = false;
    await expect.poll(() => has(a, "note"), { timeout: 10000 }).toBe(1);
    expect(
      await a.evaluate(() => window.probe.events.map((e) => e.kind)),
    ).toEqual(["note", "message"]);
    await expect.poll(() => has(b, "message")).toBe(1);
  } finally {
    await Promise.all([a.close(), b.close()]);
    await host.close();
  }
});
