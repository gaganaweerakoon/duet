import { ink } from "@/live/features/us/ink";
import type { Line, Row } from "@/live/features/us/state";
import { record, validId, validItem, type Item } from "./events";

export const textLimit = 1000;
export type List = "notes" | "plans";
function text(value: unknown): value is string {
  return (
    typeof value === "string" && value.length <= textLimit && !!value.trim()
  );
}
// The Pair stream is in server order with local pending events at the end.
// Adds take their IDs from the transport. An edit can never create a row.
export function activities(events: readonly Item[]) {
  const rows = { notes: new Map<string, Row>(), plans: new Map<string, Row>() };
  const lines = new Map<string, Line>();
  let board = "";
  const seen = new Set<string>();
  for (const e of events) {
    if (
      !e ||
      (e.kind !== "drawing" && e.kind !== "notes" && e.kind !== "plans") ||
      !validItem(e) ||
      seen.has(e.id)
    )
      continue;
    const d = e.data;
    if (!record(d) || d.v !== 1) continue;
    seen.add(e.id);
    if (e.kind === "drawing") {
      const side = e.own ? "a" : "b";
      if (d.kind === "clear") {
        lines.clear();
        board = e.id;
      }
      if (
        d.kind === "undo" &&
        validId(d.target) &&
        lines.get(d.target)?.side === side
      )
        lines.delete(d.target);
      if (d.kind === "stroke" && d.board === board && ink(d.ink)) {
        const { points, color, width } = d.ink;
        lines.set(e.id, { id: e.id, side, points, color, width });
      }
      continue;
    }
    const list = rows[e.kind];
    if (d.kind === "add" && text(d.text))
      list.set(e.id, { id: e.id, text: d.text, done: false });
    if (!validId(d.target)) continue;
    const entry = list.get(d.target);
    if (!entry) continue;
    if (d.kind === "remove") list.delete(d.target);
    if (d.kind === "edit" && text(d.text)) entry.text = d.text;
    if (d.kind === "done" && e.kind === "plans" && typeof d.value === "boolean")
      entry.done = d.value;
  }
  return {
    notes: [...rows.notes.values()],
    plans: [...rows.plans.values()],
    board,
    lines: [...lines.values()],
  };
}
