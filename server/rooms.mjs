import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";

const TTL = 150_000;
const POLL_INTERVAL = 1000;
const capability = () => randomBytes(32).toString("base64url");
const invitation = /^Duet2\.[\w-]{32}$/;
const secret = /^[\w-]{43}$/;

export class Rejection extends Error {
  constructor(status) {
    super("Request rejected");
    this.status = status;
  }
}

function check(ok, status = 400) {
  if (!ok) throw new Rejection(status);
}

// Only accept the existing Peer envelope. Bound inflation separately from
// the HTTP body limit. The browser still performs full WebRTC validation.
function description(value, role) {
  const parts = value.split(".");
  const [version, kind, key, payload] = parts;
  check(
    parts.length === 4 &&
      version === "Duet1" &&
      kind === role &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(key) &&
      payload.length > 0 &&
      payload.length <= 32_000,
  );
  const bytes = Buffer.from(payload, "base64");
  check(bytes.toString("base64") === payload);
  let sdp;
  try {
    sdp = new TextDecoder("utf-8", { fatal: true }).decode(
      gunzipSync(bytes, { maxOutputLength: 64_000 }),
    );
  } catch {
    throw new Rejection(400);
  }
  check(
    /^v=0\r?\n/.test(sdp) &&
      !sdp.includes("\0") &&
      /^m=application \d+ .*SCTP/m.test(sdp) &&
      /^a=fingerprint:sha-\d+ [\da-f:]+/im.test(sdp) &&
      /^a=candidate:\S+ /m.test(sdp) &&
      /^a=ice-ufrag:\S+/m.test(sdp) &&
      /^a=ice-pwd:\S+/m.test(sdp),
  );
  return key;
}

const fields = {
  create: ["offer"],
  join: ["invite"],
  answer: ["joiner", "answer"],
  poll: ["creator"],
  cancel: ["capability"],
};

export function createRooms({ now = Date.now, capacity = 128 } = {}) {
  const creators = new Map(),
    invitations = new Map(),
    joiners = new Map();

  function remove(room) {
    creators.delete(room.creator);
    invitations.delete(room.invite);
    if (room.joiner) joiners.delete(room.joiner);
  }
  function expire() {
    const time = now();
    for (const room of creators.values()) {
      if (room.deadline <= time) remove(room);
    }
  }

  // Admission, claim and consumption each run synchronously, including the
  // final expiry check. No request can interleave a read and a state change.
  function handle(action, data) {
    check(Object.hasOwn(fields, action), 404);
    const names = fields[action];
    check(
      data &&
        typeof data === "object" &&
        !Array.isArray(data) &&
        Object.keys(data).length === names.length &&
        names.every(
          (name) => Object.hasOwn(data, name) && typeof data[name] === "string",
        ),
    );
    expire();
    switch (action) {
      case "create": {
        check(creators.size < capacity, 503);
        const key = description(data.offer, "offer");
        const invite = "Duet2." + randomBytes(24).toString("base64url");
        const creator = capability();
        const room = {
          creator,
          invite,
          key,
          offer: data.offer,
          deadline: now() + TTL,
          nextPoll: 0,
        };
        creators.set(creator, room);
        invitations.set(invite, room);
        return { invite, creator, remaining: TTL };
      }
      case "join": {
        check(invitation.test(data.invite));
        const room = invitations.get(data.invite);
        check(room, 410);
        check(!room.joiner, 409);
        const joiner = capability();
        room.joiner = joiner;
        joiners.set(joiner, room);
        const offer = room.offer;
        delete room.offer;
        return { joiner, offer, remaining: room.deadline - now() };
      }
      case "answer": {
        check(secret.test(data.joiner), 403);
        const room = joiners.get(data.joiner);
        check(room, 410);
        check(!room.answer, 409);
        check(description(data.answer, "answer") === room.key);
        check(room.deadline > now(), 410);
        room.answer = data.answer;
        return { accepted: true };
      }
      case "poll": {
        check(secret.test(data.creator), 403);
        const room = creators.get(data.creator);
        check(room, 410);
        const time = now();
        check(time >= room.nextPoll, 429);
        room.nextPoll = time + POLL_INTERVAL;
        if (room.answer) {
          remove(room);
          return { answer: room.answer };
        }
        return {
          pending: room.joiner ? "answer" : "join",
          remaining: room.deadline - time,
        };
      }
      case "cancel": {
        check(secret.test(data.capability), 403);
        const room =
          creators.get(data.capability) ?? joiners.get(data.capability);
        if (room) remove(room);
        // Idempotent, without confirming whether a capability was live.
        return { canceled: true };
      }
    }
  }

  return {
    handle,
    expire,
    clear() {
      creators.clear();
      invitations.clear();
      joiners.clear();
    },
  };
}
