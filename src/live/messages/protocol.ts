// The only channel 0 traffic here is the original Peer text fallback.
export const CHANNEL = "duet-messages-v1";
export const LIMIT = 4000;
export const MAX_ROWS = 500;
export const MAX_QUEUE = 32;
export const emojis = ["❤️", "👍", "😂", "🥹", "🔥", "🎉"] as const;
export type Stamp = { id: string; clock: number };
export type Post = Stamp & {
  kind: "post";
  text: string;
  reply?: string;
  permit?: string;
};
export type Change = Stamp & { target: string } & (
    | { kind: "edit"; text: string }
    | { kind: "delete" }
    | { kind: "pin"; on: boolean }
    | { kind: "reaction"; emoji: string }
  );
export type Operation = Post | Change;
export type Control =
  | { kind: "hello"; id: string; echo?: string }
  | {
      kind:
        | "prior"
        | "ack"
        | "read"
        | "reject"
        | "request"
        | "allow"
        | "decline"
        | "withdraw";
      id: string;
    };
export type Frame = Control | Operation;
export const uid = (): string => crypto.randomUUID();
export function validText(value: unknown): value is string {
  return typeof value === "string" && value.length <= LIMIT && !!value.trim();
}
function uuid(s: unknown): s is string {
  return (
    typeof s === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s)
  );
}
const MAX_BYTES = 25_000;
const encoder = new TextEncoder();
export function encode(frame: Frame) {
  const raw = JSON.stringify({ v: 1, ...frame });
  return encoder.encode(raw).length <= MAX_BYTES ? raw : null;
}

// Reconstruct checked values instead of copying arbitrary keys into the store.
export function decode(data: unknown): Frame | null {
  if (
    typeof data !== "string" ||
    data.length > MAX_BYTES ||
    encoder.encode(data).length > MAX_BYTES
  )
    return null;
  let f;
  try {
    f = JSON.parse(data);
  } catch {
    return null;
  }
  if (!f || f.v !== 1 || !uuid(f.id)) return null;
  const { kind, id, clock, target, text, reply, permit, echo } = f;
  switch (kind) {
    case "hello":
      return echo === undefined || uuid(echo) ? { kind, id, echo } : null;
    case "prior":
    case "ack":
    case "read":
    case "reject":
    case "request":
    case "allow":
    case "decline":
    case "withdraw":
      return { kind, id };
  }
  if (
    !Number.isSafeInteger(clock) ||
    clock < 1 ||
    clock > Number.MAX_SAFE_INTEGER / 2
  )
    return null;
  if (kind === "post") {
    if (
      !validText(text) ||
      (reply !== undefined && !uuid(reply)) ||
      (permit !== undefined && !uuid(permit))
    )
      return null;
    return { kind, id, clock, text, reply, permit };
  }
  if (!uuid(target) || target === id) return null;
  switch (kind) {
    case "edit":
      return validText(text) ? { kind, id, clock, target, text } : null;
    case "delete":
      return { kind, id, clock, target };
    case "pin":
      return typeof f.on === "boolean"
        ? { kind, id, clock, target, on: f.on }
        : null;
    case "reaction":
      return emojis.includes(f.emoji) || f.emoji === ""
        ? { kind, id, clock, target, emoji: f.emoji }
        : null;
    default:
      return null;
  }
}

export function compare(a: Stamp, b: Stamp) {
  return a.clock - b.clock || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
export type Receipt =
  "queued" | "sending" | "sent" | "delivered" | "read" | "failed";
export type Row = Stamp & {
  at: number;
  text: string;
  own: boolean;
  reply?: string;
  basic?: boolean;
  archived?: boolean;
  status?: Receipt;
  deleted?: boolean;
  edited?: Stamp;
  myReaction?: Stamp & { emoji: string };
  theirReaction?: Stamp & { emoji: string };
  readSent?: boolean;
};
export type Pin = Stamp & { target?: string };
export type Job = {
  op: Operation;
  due: number;
  attempts: number;
  next: number;
  failed?: boolean;
  basic?: boolean;
  sent?: boolean;
  reason?: string;
};
export type Thread = {
  id: string;
  at: number;
  rows: Row[];
  jobs: Job[];
  pin?: Pin;
};
export const empty = (): Thread => ({
  id: uid(),
  at: Date.now(),
  rows: [],
  jobs: [],
});

// A delete is terminal. Edits, the shared pin, and each participant's
// reaction are independent registers ordered by logical time and operation ID.
export function apply(thread: Thread, op: Change, own: boolean) {
  const row = thread.rows.find((r) => r.id === op.target);
  if (
    !row ||
    row.basic ||
    row.archived ||
    ((op.kind === "edit" || op.kind === "delete") && row.own !== own)
  )
    return false;
  if (row.deleted) return op.kind === "delete";
  const stamp = { id: op.id, clock: op.clock };
  switch (op.kind) {
    case "edit":
      if (!row.edited || compare(op, row.edited) > 0) {
        row.text = op.text;
        row.edited = stamp;
      }
      break;
    case "delete":
      // Pending edits must not retain or re-send deleted content.
      thread.jobs = thread.jobs.filter(
        (j) => !("target" in j.op) || j.op.target !== row.id,
      );
      row.deleted = true;
      row.text = "";
      delete row.reply;
      delete row.myReaction;
      delete row.theirReaction;
      delete row.edited;
      if (thread.pin?.target === row.id) delete thread.pin.target;
      break;
    case "reaction": {
      const side = own ? "myReaction" : "theirReaction";
      if (!row[side] || compare(op, row[side]) > 0)
        row[side] = { ...stamp, emoji: op.emoji };
      break;
    }
    case "pin":
      if (!thread.pin || compare(op, thread.pin) > 0)
        thread.pin = { ...stamp, target: op.on ? row.id : undefined };
  }
  return true;
}
