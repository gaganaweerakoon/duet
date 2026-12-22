// Structural subset so the feature can build on goal-3/base before pair.ts lands.
export type Item = {
  id: string;
  own: boolean;
  at: number;
  kind: string;
  data: unknown;
  pending?: boolean;
  failed?: boolean;
  expires?: number;
  seq?: number;
};
export type Pair = {
  pairId: string | null;
  unpairPending?: boolean;
  status: string;
  connected: boolean;
  online: boolean;
  events: readonly Item[];
  now(): number;
  send(kind: string, data: Record<string, unknown>): Promise<unknown>;
  retry(id: string): Promise<unknown>;
};
export function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[\w:.-]{1,128}$/.test(id);
export function validItem(e: Item) {
  return (
    !!e &&
    validId(e.id) &&
    typeof e.own === "boolean" &&
    Number.isSafeInteger(e.at) &&
    e.at >= 0 &&
    !e.failed
  );
}
export const moods = [
  "☀️ Sunny",
  "☕ Cozy",
  "🌙 Sleepy",
  "🌻 Happy",
  "💭 Missing you",
  "💚 Loved",
  "🌧️ A bit low",
  "🎧 Focused",
];
export function moodOf(events: readonly Item[], own: boolean) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i],
      d = e?.data;
    if (
      e?.kind === "mood" &&
      validItem(e) &&
      e.own === own &&
      record(d) &&
      d.v === 1 &&
      typeof d.value === "string" &&
      (d.value === "" || moods.includes(d.value))
    )
      return d.value;
  }
  return "";
}
