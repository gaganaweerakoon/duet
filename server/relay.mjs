// Portable Worker code. The Node adapter supplies the same D1 operations.
// Payloads, device tokens and invitations must never be logged.
const minute = 60000,
  day = 86400000,
  partSize = 256 * 1024;
const token = /^[a-zA-Z0-9_-]{43}$/;
const identifier = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const validId = (value) => typeof value === "string" && identifier.test(value);
const sealed = (v, limit) =>
  typeof v === "string" &&
  v.length >= 40 &&
  v.length <= limit &&
  /^[A-Za-z0-9+/]+={0,2}$/.test(v) &&
  v.length % 4 === 0;
const integer = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const digest = async (value) =>
  btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
      ),
    ),
  );
function guard(ok, status = 400) {
  if (!ok) throw status;
}
async function json(req, max) {
  guard(
    /^application\/json(?:;\s*charset=utf-8)?$/i.test(
      req.headers.get("content-type") || "",
    ) && !req.headers.has("content-encoding"),
    415,
  );
  guard(req.body && Number(req.headers.get("content-length")) <= max, 413);
  let bytes = 0,
    text = "";
  const decode = new TextDecoder("utf8", { fatal: true });
  try {
    for await (const chunk of req.body) {
      bytes += chunk.length;
      guard(bytes <= max, 413);
      text += decode.decode(chunk, { stream: true });
    }
    const obj = JSON.parse(text + decode.decode());
    guard(obj && typeof obj === "object" && !Array.isArray(obj));
    return obj;
  } catch (e) {
    throw e === 413 ? 413 : 400;
  }
}
// Bound requests before any database work. Creation and claim also have
// database-backed limits across Worker isolates.
const callers = new Map();
function admit(addr, now) {
  let slot = callers.get(addr);
  if (!slot || slot.end <= now) {
    if (callers.size >= 2048)
      for (const [k, s] of callers) if (s.end <= now) callers.delete(k);
    guard(callers.size < 2048, 429);
    slot = { end: now + minute, n: 0 };
    callers.set(addr, slot);
  }
  guard(++slot.n <= 900, 429);
}
async function handle(req, db, now, env) {
  const url = new URL(req.url),
    op = url.pathname.slice("/api/v3/".length);
  guard(
    !url.search &&
      [
        "ice",
        "create",
        "join",
        "sync",
        "send",
        "unpair",
        "begin",
        "put",
        "finish",
        "meta",
        "get",
        "remove",
      ].includes(op),
    404,
  );
  guard(req.method === "POST", 405);
  guard(
    req.headers.get("origin") === url.origin &&
      [null, "same-origin", "none"].includes(req.headers.get("sec-fetch-site")),
    403,
  );
  const addr = req.headers.get("cf-connecting-ip") || "unknown";
  admit(addr, now);
  const pass = req.headers.get("x-duet-device");
  guard(pass && token.test(pass), 401);
  const body = await json(
    req,
    op === "put" ? 351000 : op === "send" ? 89000 : 2048,
  );
  const { pairId: id } = body;
  guard(validId(id));
  const key = await digest(pass),
    q = (sql, ...args) => db.prepare(sql).bind(...args);
  async function limit(bucket, count) {
    const r = await q(
      "INSERT INTO d3_limit VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits",
      await digest(Math.floor(now / minute) + ":" + bucket),
      now + minute,
      count,
    ).first();
    guard(r, 429);
  }
  async function sweep() {
    await db.batch([
      q("DELETE FROM d3_limit WHERE until_ms<=?", now),
      q("DELETE FROM d3_revoked WHERE until_ms<=?", now),
      // A timed-out creation response may arrive after the invite expired.
      // Retire the id before sweeping so that retry cannot reopen the code.
      q(
        "INSERT OR IGNORE INTO d3_revoked SELECT id,? FROM d3_pair WHERE member IS NULL AND deadline<=?",
        now + day,
        now,
      ),
      q("DELETE FROM d3_pair WHERE member IS NULL AND deadline<=?", now),
      q(
        "DELETE FROM d3_event WHERE rowid IN (SELECT rowid FROM d3_event WHERE expires<=? LIMIT 128)",
        now,
      ),
      q(
        "DELETE FROM d3_file WHERE rowid IN (SELECT rowid FROM d3_file WHERE expires<=? LIMIT 8)",
        now,
      ),
    ]);
  }
  if (op === "create" || op === "join") {
    await limit(op + ":" + addr, op === "create" ? 12 : 30);
    const { ticket, name } = body;
    guard(
      typeof ticket === "string" && token.test(ticket) && sealed(name, 512),
    );
    const proof = await digest(ticket);
    if (op === "create") {
      await sweep();
      guard(
        integer(body.issued, Number.MAX_SAFE_INTEGER) &&
          Math.abs(now - body.issued) < 10 * minute,
        410,
      );
      await q(
        `INSERT OR IGNORE INTO d3_pair(id,creator,ticket,first_name,deadline,seen_a)
 SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM d3_revoked WHERE id=?)
 AND (SELECT count(*) FROM d3_pair)<128`,
        id,
        key,
        proof,
        name,
        now + 5 * minute,
        now,
        id,
      ).run();
    } else {
      // A second request by the winning device is a read, never a new claim.
      await q(
        "UPDATE d3_pair SET member=?,second_name=?,seen_b=? WHERE id=? AND ticket=? AND creator<>? AND member IS NULL AND deadline>?",
        key,
        name,
        now,
        id,
        proof,
        key,
        now,
      ).run();
    }
    const row = await q(
      "SELECT deadline,member FROM d3_pair WHERE id=? AND ticket=? AND " +
        (op === "create" ? "creator" : "member") +
        "=?",
      id,
      proof,
      key,
    ).first();
    guard(row, op === "join" ? 410 : 409);
    return { deadline: row.deadline };
  }
  const p = await q(
    "SELECT * FROM d3_pair WHERE id=? AND (creator=? OR member=?)",
    id,
    key,
    key,
  ).first();
  guard(p, 401);
  const side = Number(p.member === key);
  if (op === "unpair") {
    await db.batch([
      q(
        "INSERT OR IGNORE INTO d3_revoked SELECT id,? FROM d3_pair WHERE id=? AND (creator=? OR member=?)",
        now + day,
        id,
        key,
        key,
      ),
      q(
        "DELETE FROM d3_pair WHERE id=? AND (creator=? OR member=?)",
        id,
        key,
        key,
      ),
    ]);
    return { revoked: true };
  }
  if (!p.member && p.deadline <= now) {
    await sweep();
    throw 410;
  }
  if (op === "sync") {
    const { after } = body;
    guard(integer(after, Number.MAX_SAFE_INTEGER));
    const col = side ? "seen_b" : "seen_a";
    if (now - p[col] >= 18000) {
      await q(
        "UPDATE d3_pair SET " + col + "=? WHERE id=? AND " + col + "<=?",
        now,
        id,
        now - 18000,
      ).run();
      if (now - p[col] > minute || Math.random() < 0.08) await sweep();
    }
    const peer = side ? p.seen_a : p.seen_b;
    const rows = p.member
      ? (
          await q(
            "SELECT seq,id,side,at,ttl,body FROM d3_event WHERE pair_id=? AND seq>? AND expires>? ORDER BY seq LIMIT 20",
            id,
            after,
            now,
          ).all()
        ).results
      : [];
    return {
      side,
      peerName: side ? p.first_name : p.second_name,
      deadline: p.deadline,
      online: !!p.member && now - peer < 45000,
      rows,
      more: rows.length === 20,
    };
  }
  guard(p.member, 409);
  if (op === "ice") {
    await limit("ice:" + key, 12);
    return { servers: await iceServers(env, now) };
  }
  if (op === "send") {
    const { event, ttl, box } = body;
    guard(
      validId(event) && [0, 7, 15, 45, 60].includes(ttl) && sealed(box, 87500),
    );
    await limit("send:" + key, 180);
    // The trigger advances only on actual insertion. A retry cannot allocate
    // another sequence or overwrite ciphertext, even after an ambiguous response.
    await q(
      `INSERT OR IGNORE INTO d3_event(pair_id,seq,id,side,at,ttl,expires,body)
 SELECT id,seq+1,?,?,?,?,?,? FROM d3_pair WHERE id=? AND member IS NOT NULL
 AND (creator=? OR member=?) AND event_count<10000 AND event_bytes+?<=16777216
 AND (SELECT coalesce(sum(event_bytes),0) FROM d3_pair)+?<=67108864`,
      event,
      side,
      now,
      ttl,
      now + (ttl ? ttl * 1000 : 90 * day),
      box,
      id,
      key,
      key,
      box.length,
      box.length,
    ).run();
    const row = await q(
      "SELECT seq,at,side,ttl,body FROM d3_event WHERE pair_id=? AND id=?",
      id,
      event,
    ).first();
    guard(row, 507);
    guard(row.side === side && row.body === box && row.ttl === ttl, 409);
    return { seq: row.seq, at: row.at };
  }
  return files(q, op, body, id, side, now, limit);
}
export async function relay(req, db, now = Date.now(), env = {}) {
  let status = 200,
    result;
  try {
    result = await handle(req, db, now, env);
  } catch (e) {
    status = typeof e === "number" ? e : 503;
    result = { error: "Request unavailable" };
  }
  return Response.json(
    { now, ...result },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    },
  );
}
const supported =
  /^(?:image\/(?:png|jpeg|gif|webp|avif|heic|heif)|audio\/(?:mpeg|webm|ogg|mp4|wav|aac|x-wav|flac|3gpp)|video\/(?:webm|mp4|quicktime|3gpp|ogg)|text\/(?:plain|csv)|application\/(?:octet-stream|pdf|zip|json|msword|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)))$/;
async function files(q, op, body, id, side, now, limit) {
  const { file, bytes, mime, part, box } = body;
  guard(validId(file));
  if (op === "begin") {
    guard(integer(bytes, 16 * 1024 * 1024) && bytes > 0, 413);
    guard(typeof mime === "string" && supported.test(mime), 415);
    await limit("files:" + id, 40);
    await q(
      `INSERT OR IGNORE INTO d3_file(pair_id,id,side,bytes,mime,expires)
 SELECT id,?,?,?,?,? FROM d3_pair WHERE id=? AND member IS NOT NULL AND
 (SELECT count(*) FROM d3_file WHERE pair_id=?) < 256 AND
 (SELECT coalesce(sum(bytes),0) FROM d3_file WHERE pair_id=?) + ? <= 67108864 AND
 (SELECT coalesce(sum(bytes),0) FROM d3_file) + ? <= 134217728`,
      file,
      side,
      bytes,
      mime,
      now + 30 * minute,
      id,
      id,
      id,
      bytes,
      bytes,
    ).run();
  }
  const info = await q(
    "SELECT side,bytes,mime,expires,complete FROM d3_file WHERE pair_id=? AND id=? AND expires>?",
    id,
    file,
    now,
  ).first();
  guard(info, op === "begin" ? 507 : 404);
  const parts = Math.ceil(info.bytes / partSize);
  if (op === "get" || op === "meta") {
    guard(info.complete, 404);
    if (op === "meta")
      return { bytes: info.bytes, mime: info.mime, expires: info.expires };
    guard(integer(part, parts - 1));
    const row = await q(
      "SELECT body FROM d3_chunk WHERE pair_id=? AND file_id=? AND part=?",
      id,
      file,
      part,
    ).first();
    guard(row, 404);
    return { box: row.body };
  }
  guard(info.side === side, 403);
  if (op === "begin") {
    guard(info.mime === mime && info.bytes === bytes, 409);
    return { parts };
  }
  if (op === "remove") {
    await q(
      "DELETE FROM d3_file WHERE pair_id=? AND id=? AND side=?",
      id,
      file,
      side,
    ).run();
    return { removed: true };
  }
  if (op === "put") {
    guard(!info.complete, 409);
    guard(integer(part, parts - 1) && sealed(box, 349568));
    guard(
      atob(box).length ===
        Math.min(partSize, info.bytes - part * partSize) + 28,
      413,
    );
    const saved = await q(
      `INSERT INTO d3_chunk SELECT pair_id,id,?,? FROM d3_file WHERE pair_id=? AND id=? AND complete=0
 ON CONFLICT(pair_id,file_id,part) DO NOTHING`,
      part,
      box,
      id,
      file,
    ).run();
    if (!saved.meta.changes)
      guard(
        await q(
          "SELECT 1 FROM d3_chunk WHERE pair_id=? AND file_id=? AND part=? AND body=?",
          id,
          file,
          part,
          box,
        ).first(),
        409,
      );
    return { stored: true };
  }
  if (!info.complete)
    guard(
      await q(
        `UPDATE d3_file SET complete=1,expires=? WHERE pair_id=? AND id=? AND complete=0 AND
 (SELECT count(*) FROM d3_chunk WHERE pair_id=? AND file_id=?)=? RETURNING id`,
        now + 30 * day,
        id,
        file,
        id,
        file,
        parts,
      ).first(),
      409,
    );
  return { complete: true };
}

// Standard coturn REST shared-secret credentials. The long-lived secret
// stays in the runtime environment, never in the app or the database.
async function iceServers(env, now) {
  const list = (value, pattern) =>
    String(value)
      .split(",")
      .map((x) => x.trim())
      .filter((x) => pattern.test(x))
      .slice(0, 4);
  const stun = list(
    env.DUET_STUN_URLS ?? "stun:stun.cloudflare.com:3478",
    /^stuns?:[\w.-]+(?::\d{1,5})?$/,
  );
  const turn = list(
    env.DUET_TURN_URLS ?? "",
    /^turns?:[\w.-]+(?::\d{1,5})?(?:\?transport=(?:udp|tcp))?$/,
  );
  const servers = stun.length ? [{ urls: stun }] : [];
  if (
    turn.length &&
    typeof env.DUET_TURN_SECRET === "string" &&
    env.DUET_TURN_SECRET.length >= 32
  ) {
    const username = Math.floor(now / 1000 + 600) + ":" + crypto.randomUUID();
    const text = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      text.encode(env.DUET_TURN_SECRET),
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"],
    );
    const credential = btoa(
      String.fromCharCode(
        ...new Uint8Array(
          await crypto.subtle.sign("HMAC", key, text.encode(username)),
        ),
      ),
    );
    servers.push({ urls: turn, username, credential });
  }
  return servers;
}
