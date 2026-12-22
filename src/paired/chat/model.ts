import { fileData, type FileData } from "./files";
import { emojis, validText } from "../../live/messages/protocol";

// The pairing module owns identity, server ordering, retries and file access.
// Structural types let this feature also build independently on goal-3/base.
export type Item = {
  id: string;
  kind: string;
  data: unknown;
  own: boolean;
  at: number;
  pending?: boolean;
  failed?: boolean;
  expires?: number;
};
export interface Pair {
  pairId: string;
  name: string;
  partner: string;
  unpairPending?: boolean;
  events: readonly Item[];
  connected: boolean;
  online: boolean;
  iceServers?(): Promise<RTCIceServer[]>;
  send(kind: string, data: unknown): Promise<string>;
  retry(id: string): Promise<void>;
  now(): number;
  upload(blob: Blob, signal?: AbortSignal): Promise<string>;
  download(ref: string, signal?: AbortSignal): Promise<Blob>;
  removeFile(ref: string): Promise<void>;
}
export const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
export const id = (v: unknown): v is string =>
  typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,180}$/.test(v);
export const gesture = (text: string) => text === "/hug" || text === "/kiss";
export const messageText = (v: unknown): v is string =>
  validText(v) && !gesture(v.trim());
export function unique(events: readonly Item[]) {
  const seen = new Set<string>();
  return events.filter((e) => {
    if (
      !e ||
      !id(e.id) ||
      seen.has(e.id) ||
      typeof e.own !== "boolean" ||
      !Number.isSafeInteger(e.at) ||
      e.at < 0 ||
      e.at > 8640000000000000 ||
      !object(e.data)
    )
      return false;
    seen.add(e.id);
    return true;
  });
}
export type Row = Item & {
  text: string;
  file?: FileData;
  decision?: "accepted" | "declined";
  reply?: string;
  edited?: boolean;
  deleted?: boolean;
  mine?: string;
  theirs?: string;
  delivered?: boolean;
  read?: boolean;
};
// Pair publishes a new ordered array on each update. Share one projection
// between preview, the receipt controller and the timeline for that snapshot.
const snapshots = new WeakMap<readonly Item[], ReturnType<typeof project>>();
export function conversation(events: readonly Item[]) {
  const saved = snapshots.get(events);
  if (saved) return saved;
  const result = project(events);
  snapshots.set(events, result);
  return result;
}
function project(events: readonly Item[]) {
  const all = unique(events);
  const rows = new Map<string, Row>();
  const tokens = new Set<string>();
  for (const e of all) {
    const d = e.data;
    if (!object(d)) continue;
    const file = fileData(e.kind, d);
    const text = file
      ? file.kind === "sticker"
        ? "Sticker"
        : file.circle
          ? "Video message"
          : file.kind === "voice"
            ? "Voice message"
            : file.name
      : e.kind === "message" && messageText(d.text)
        ? d.text
        : undefined;
    if (!text) continue;
    if (id(d.token)) {
      const key = String(e.own) + ":" + d.token;
      if (tokens.has(key)) continue;
      tokens.add(key);
    }
    rows.set(e.id, {
      ...e,
      text,
      file,
      reply: id(d.reply) ? d.reply : undefined,
    });
  }
  let pin: string | undefined;
  for (const e of all) {
    const d = e.data;
    if (!object(d) || e.failed) continue;
    if (
      e.kind === "receipt" &&
      Array.isArray(d.ids) &&
      d.ids.length <= 64 &&
      (d.state === "read" || d.state === "delivered")
    ) {
      for (const key of d.ids) {
        const row = id(key) ? rows.get(key) : undefined;
        if (!row || row.own === e.own) continue;
        row.delivered = true;
        if (d.state === "read") row.read = true;
      }
      continue;
    }
    const row = id(d.target) ? rows.get(d.target) : undefined;
    if (!row || row.deleted) continue;
    if (
      e.kind === "fileDecision" &&
      row.file &&
      row.own !== e.own &&
      (d.state === "accepted" || d.state === "declined")
    )
      row.decision = d.state;
    if (e.kind === "delete" && row.own === e.own) {
      row.deleted = true;
      row.text = "Message deleted";
      delete row.reply;
      delete row.mine;
      delete row.theirs;
      if (pin === row.id) pin = undefined;
    } else if (
      e.kind === "edit" &&
      row.own === e.own &&
      row.kind === "message" &&
      messageText(d.text)
    ) {
      row.text = d.text;
      row.edited = true;
    } else if (e.kind === "pin" && typeof d.on === "boolean") {
      if (d.on) pin = row.id;
      else if (pin === row.id) pin = undefined;
    } else if (
      e.kind === "reaction" &&
      (d.emoji === "" || emojis.some((s) => s === d.emoji))
    ) {
      row[e.own ? "mine" : "theirs"] = d.emoji as string;
    }
  }
  return { rows, list: [...rows.values()], pin };
}
export const summary = (r: Row) => r.text.slice(0, 160);
export function status(r: Row) {
  return r.failed
    ? "Failed"
    : r.pending
      ? "Queued"
      : r.read
        ? "Read"
        : r.delivered
          ? "Delivered"
          : "Sent";
}
