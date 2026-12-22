import { createRooms, Rejection } from "./rooms.mjs";

const prefix = "/api/pair/";
const maxBody = 33_000;
const minute = 60_000;

// Loopback for Vite and local use. A private TLS terminator must preserve Host
// and set the exact HTTPS origin in the service environment at startup.
export function trustedOrigin(value) {
  if (!value) return undefined;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.origin !== value)
    throw Error(
      "DUET_ORIGIN must be an exact HTTPS origin, without a trailing slash",
    );
  return url;
}

export function validHost(request, origin) {
  const host = request.headers.host;
  if (origin) return host === origin.host;
  const port = request.socket.localPort;
  return ["localhost", "127.0.0.1", "[::1]"].some(
    (name) => host === name + ":" + port,
  );
}

function readJson(req) {
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      req.headers["content-type"] ?? "",
    ) ||
    req.headers["content-encoding"]
  )
    throw new Rejection(415);
  if (Number(req.headers["content-length"]) > maxBody) throw new Rejection(413);
  return new Promise((resolve, reject) => {
    let length = 0;
    const chunks = [];
    const timeout = setTimeout(() => fail(408), 8000);
    function cleanup() {
      clearTimeout(timeout);
      req.off("data", read);
      req.off("end", done);
      req.off("aborted", aborted);
    }
    function fail(status) {
      cleanup();
      reject(new Rejection(status));
    }
    function aborted() {
      fail(400);
    }
    function read(chunk) {
      length += chunk.length;
      if (length > maxBody) return fail(413);
      chunks.push(chunk);
    }
    function done() {
      cleanup();
      try {
        const raw = new TextDecoder("utf-8", { fatal: true }).decode(
          Buffer.concat(chunks),
        );
        resolve(JSON.parse(raw));
      } catch {
        reject(new Rejection(400));
      }
    }
    req.on("data", read);
    req.once("end", done);
    req.once("aborted", aborted);
    req.once("error", aborted);
  });
}

export function createSignaling({
  origin = process.env.DUET_ORIGIN,
  now = Date.now,
  capacity,
} = {}) {
  const trusted = trustedOrigin(origin);
  const rooms = createRooms({ now, capacity });
  const clients = new Map();
  let inFlight = 0;
  function sweep() {
    rooms.expire();
    for (const [address, bucket] of clients)
      if (bucket.until <= now()) clients.delete(address);
  }
  const timer = setInterval(sweep, 5000);
  timer.unref();
  function close() {
    clearInterval(timer);
    rooms.clear();
    clients.clear();
  }
  function admit(address, action) {
    const time = now();
    let bucket = clients.get(address);
    if (!bucket || bucket.until <= time) {
      if (!bucket && clients.size >= 1024) throw new Rejection(429);
      bucket = { until: time + minute, requests: 0, creates: 0 };
      clients.set(address, bucket);
    }
    if (
      ++bucket.requests > 180 ||
      (action === "create" && ++bucket.creates > 12)
    )
      throw new Rejection(429);
  }

  async function middleware(req, res, next) {
    if (!req.url?.startsWith(prefix)) return next();
    const action = req.url.slice(prefix.length);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    function send(status, payload) {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status);
      res.end(JSON.stringify(payload));
    }
    try {
      const expected = trusted?.origin ?? "http://" + req.headers.host;
      if (
        !validHost(req, trusted) ||
        (req.headers.origin !== undefined && req.headers.origin !== expected) ||
        (req.headers["sec-fetch-site"] &&
          !["same-origin", "none"].includes(req.headers["sec-fetch-site"]))
      )
        throw new Rejection(403);
      admit(req.socket.remoteAddress, action);
      if (action === "health" && req.method === "GET")
        return send(200, { ok: true });
      if (req.method !== "POST") throw new Rejection(405);
      if (req.headers.origin !== expected) throw new Rejection(403);
      if (inFlight >= 64) throw new Rejection(503);
      inFlight++;
      try {
        const body = await readJson(req);
        if (!res.destroyed) send(200, rooms.handle(action, body));
      } finally {
        inFlight--;
      }
    } catch (error) {
      const status = error instanceof Rejection ? error.status : 500;
      if (!req.complete) res.setHeader("Connection", "close");
      send(status, { error: "Request rejected" });
    }
  }
  return { middleware, close };
}
