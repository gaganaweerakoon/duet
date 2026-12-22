// Sites uses short-lived shared rooms because two requests can reach different
// Workers. Only digests and sealed values are written to the database.
const utf8 = new TextEncoder();
function base64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const token = (n) =>
  base64(random(n))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const hash = async (s) =>
  base64(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(s))));
async function key(secret) {
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest(
      "SHA-256",
      utf8.encode("duet-pair-v1:" + secret),
    ),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
async function seal(secret, data) {
  const iv = random(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(secret),
    utf8.encode(JSON.stringify(data)),
  );
  return base64(iv) + base64(new Uint8Array(ciphertext));
}
async function unseal(secret, s) {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(s.slice(0, 16)) },
    await key(secret),
    bytes(s.slice(16)),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
function check(condition, status = 400) {
  if (!condition) throw status;
}
async function limited(stream, max) {
  check(stream);
  let data = "",
    count = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for await (const part of stream) {
    count += part.byteLength;
    check(count <= max, 413);
    data += decoder.decode(part, { stream: true });
  }
  return data + decoder.decode();
}
async function validate(envelope, role) {
  const [version, type, id, payload, ...extra] = envelope.split(".");
  check(
    !extra.length &&
      version === "Duet1" &&
      type === role &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) &&
      payload &&
      payload.length <= 32000,
  );
  try {
    const sdp = await limited(
      new Response(bytes(payload)).body.pipeThrough(
        new DecompressionStream("gzip"),
      ),
      64000,
    );
    check(
      /^v=0\r?\n/.test(sdp) &&
        !sdp.includes("\0") &&
        /^m=application \d+ .*SCTP/m.test(sdp) &&
        /^a=fingerprint:sha-\d+ [\da-f:]+/im.test(sdp) &&
        /^a=candidate:\S+ /m.test(sdp) &&
        /^a=ice-ufrag:\S+/m.test(sdp) &&
        /^a=ice-pwd:\S+/m.test(sdp),
    );
  } catch {
    throw 400;
  }
  return id;
}
const fields = {
  create: ["offer"],
  join: ["invite"],
  poll: ["creator"],
  answer: ["joiner", "answer"],
  cancel: ["capability"],
};
const secret = /^[\w-]{43}$/;
async function handle(req, db, now) {
  const url = new URL(req.url),
    op = url.pathname.slice("/api/pair/".length);
  check(!url.search, 404);
  if (op === "health" && req.method === "GET") return { ok: true };
  check(req.method === "POST", 405);
  check(Object.hasOwn(fields, op), 404);
  check(
    req.headers.get("origin") === url.origin &&
      ["same-origin", "none", null].includes(req.headers.get("sec-fetch-site")),
    403,
  );
  check(
    /^application\/json(?:;\s*charset=utf-8)?$/i.test(
      req.headers.get("content-type") || "",
    ) && !req.headers.has("content-encoding"),
    415,
  );
  check(Number(req.headers.get("content-length")) <= 33000, 413);
  const query = (sql, ...args) => db.prepare(sql).bind(...args);
  const bucket = await hash(
    Math.floor(now / 60000) +
      ":" +
      (req.headers.get("cf-connecting-ip") || "unknown"),
  );
  const quota = await query(
    "INSERT INTO duet_quota VALUES(?,?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1, creates=creates+excluded.creates WHERE hits<180 AND creates+excluded.creates<=12 RETURNING hits",
    bucket,
    now + 60000,
    Number(op === "create"),
  ).first();
  check(quota, 429);
  let data;
  try {
    data = JSON.parse(await limited(req.body, 33000));
  } catch (e) {
    throw e === 413 ? 413 : 400;
  }
  check(
    data &&
      typeof data === "object" &&
      Object.keys(data).length === fields[op].length &&
      fields[op].every((k) => typeof data[k] === "string"),
  );
  if (op === "create") {
    const id = await validate(data.offer, "offer");
    const invite = "Duet2." + token(24),
      creator = token(32),
      joiner = token(32);
    const remaining = 150000;
    const result = await db.batch([
      query("DELETE FROM duet_pair WHERE expires<=?", now),
      query("DELETE FROM duet_quota WHERE expires<=?", now),
      query(
        "INSERT INTO duet_pair(creator,invite,joiner,expires,offer,wrapped,session_id) SELECT ?,?,?,?,?,?,? WHERE (SELECT count(*) FROM duet_pair)<128",
        await hash(creator),
        await hash(invite),
        await hash(joiner),
        now + remaining,
        await seal(invite, { offer: data.offer, joiner }),
        await seal(creator, joiner),
        await hash(id),
      ),
    ]);
    check(result[2].meta.changes, 503);
    return { creator, invite, remaining };
  }
  if (op === "join") {
    check(/^Duet2\.[\w-]{32}$/.test(data.invite));
    const invite = await hash(data.invite);
    const row = await query(
      "UPDATE duet_pair SET claimed=1 WHERE invite=? AND claimed=0 AND expires>? RETURNING offer,expires",
      invite,
      now,
    ).first();
    if (!row)
      throw (await query(
        "SELECT 1 FROM duet_pair WHERE invite=? AND expires>?",
        invite,
        now,
      ).first())
        ? 409
        : 410;
    return {
      ...(await unseal(data.invite, row.offer)),
      remaining: row.expires - now,
    };
  }
  if (op === "answer") {
    check(secret.test(data.joiner), 403);
    const id = await validate(data.answer, "answer");
    const joiner = await hash(data.joiner);
    const row = await query(
      "UPDATE duet_pair SET answer=?,offer='' WHERE joiner=? AND claimed=1 AND answer IS NULL AND expires>? AND session_id=? RETURNING expires",
      await seal(data.joiner, data.answer),
      joiner,
      now,
      await hash(id),
    ).first();
    if (!row) {
      const previous = await query(
        "SELECT session_id FROM duet_pair WHERE joiner=? AND expires>?",
        joiner,
        now,
      ).first();
      if (!previous) throw 410;
      throw previous.session_id === (await hash(id)) ? 409 : 400;
    }
    return { accepted: true };
  }
  if (op === "cancel") {
    check(secret.test(data.capability), 403);
    const id = await hash(data.capability);
    await query(
      "DELETE FROM duet_pair WHERE creator=? OR joiner=?",
      id,
      id,
    ).run();
    return { canceled: true };
  }
  check(secret.test(data.creator), 403);
  const creator = await hash(data.creator);
  const row = await query(
    "UPDATE duet_pair SET next_poll=? WHERE creator=? AND expires>? AND next_poll<=? RETURNING answer,wrapped,claimed,expires",
    now + 1000,
    creator,
    now,
    now,
  ).first();
  if (!row)
    throw (await query(
      "SELECT 1 FROM duet_pair WHERE creator=? AND expires>?",
      creator,
      now,
    ).first())
      ? 429
      : 410;
  if (row.answer) {
    const consumed = await query(
      "DELETE FROM duet_pair WHERE creator=? AND expires>? RETURNING creator",
      creator,
      now,
    ).first();
    check(consumed, 410);
    return {
      answer: await unseal(await unseal(data.creator, row.wrapped), row.answer),
    };
  }
  return {
    pending: row.claimed ? "answer" : "join",
    remaining: row.expires - now,
  };
}
export async function pair(request, db, now = Date.now()) {
  let status = 200,
    body;
  try {
    body = await handle(request, db, now);
  } catch (e) {
    status = typeof e === "number" ? e : 500;
    body = { error: "Request rejected" };
  }
  return Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "cross-origin-resource-policy": "same-origin",
      "x-content-type-options": "nosniff",
    },
  });
}
