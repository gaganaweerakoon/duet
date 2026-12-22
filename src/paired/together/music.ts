import { record, validId, validItem, type Item } from "./events";
import { videoId } from "./youtube";

export const phases = [
  "consent",
  "loading",
  "ready",
  "playing",
  "paused",
  "buffering",
  "blocked",
  "failed",
  "away",
  "ended",
] as const;
export type Phase = (typeof phases)[number];
export type Song = { key: string; video: string };
export type Command = {
  id: string;
  seq: number;
  at: number;
  position: number;
  play: boolean;
};
export type Ack = { phase: Phase; at: number; position: number; id: string };
export const seconds = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 86400;
const stamp = (v: unknown, now: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= now + 5000;

export function selection(events: readonly Item[]) {
  let song: Song | undefined;
  for (const e of events) {
    if (e?.kind !== "musicState" || !validItem(e) || e.pending) continue;
    const d = e.data;
    if (!record(d) || d.v !== 1) continue;
    if (d.op === "select" && videoId(d.video))
      song = { key: e.id, video: d.video };
    if (d.op === "stop" && song && song.key === d.track) song = undefined;
  }
  return song;
}
export function initial(song: Song): Command {
  return { id: song.key, seq: 0, at: 0, position: 0, play: false };
}
export function positionAt(c: Command, now: number) {
  return c.position + (c.play ? Math.max(0, now - c.at) / 1000 : 0);
}
// Every command uses the relay sequence, never arrival order or a device clock.
// An acknowledgment carries the current timeline so a late joiner can recover
// after the short-lived command expires. It never overrides a newer revision.
export function timeline(
  events: readonly Item[],
  song: Song,
  now: number,
  previous: Command,
) {
  let command = previous;
  let partner: Ack | undefined;
  const seen = new Set<string>();
  for (const e of events) {
    if (
      e?.kind !== "music" ||
      e.pending ||
      !validItem(e) ||
      seen.has(e.id) ||
      !stamp(e.at, now) ||
      now - e.at > 60000 ||
      (e.expires !== undefined &&
        (!Number.isSafeInteger(e.expires) || e.expires <= now))
    )
      continue;
    const d = e.data;
    if (
      !record(d) ||
      d.v !== 1 ||
      d.track !== song.key ||
      d.video !== song.video
    )
      continue;
    seen.add(e.id);
    const seq = e.seq ?? e.at;
    if (!Number.isSafeInteger(seq) || seq <= 0) continue;
    let candidate: Command | undefined;
    if (
      d.op === "command" &&
      seconds(d.position) &&
      typeof d.play === "boolean" &&
      stamp(d.at, now) &&
      Math.abs(d.at - e.at) < 15000
    ) {
      candidate = {
        id: e.id,
        seq,
        position: d.position,
        play: d.play,
        at: d.at,
      };
    }
    if (
      d.op === "ack" &&
      !e.own &&
      record(d.command) &&
      stamp(d.at, now) &&
      Math.abs(d.at - e.at) < 15000 &&
      seconds(d.position) &&
      phases.some((p) => p === d.phase)
    ) {
      const c = d.command;
      if (
        !validId(c.id) ||
        typeof c.seq !== "number" ||
        !Number.isSafeInteger(c.seq) ||
        c.seq < 0 ||
        c.seq > seq ||
        typeof c.play !== "boolean" ||
        !seconds(c.position)
      )
        continue;
      if (c.seq > 0 && stamp(c.at, now) && now - c.at < 86400000) {
        candidate = {
          id: c.id,
          seq: c.seq,
          at: c.at,
          play: c.play,
          position: c.position,
        };
      } else if (c.id !== song.key || c.seq !== 0) continue;
      partner = {
        phase: d.phase as Phase,
        position: d.position,
        at: d.at,
        id: c.id,
      };
    }
    if (
      candidate &&
      (candidate.seq > command.seq ||
        (candidate.seq === command.seq && candidate.id > command.id))
    )
      command = candidate;
  }
  return {
    command,
    partner:
      partner?.id === command.id && now - partner.at < 10500
        ? partner
        : undefined,
  };
}
