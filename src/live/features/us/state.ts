import { moods } from "../../../model";
import { tracks } from "../../../experiences/tracks";

export type Side = "a" | "b";
export type Collection = "notes" | "plans";
export const gifts = ["Thinking of you", "Hug", "Kiss"] as const;
export const inks = [
  "#006849",
  "#102F29",
  "#E06934",
  "#C73872",
  "#297DCC",
  "#8866DD",
];
export const songs = tracks.map(({ title }) => title);
export const textLimit = 1000;
export const pointLimit = 400;
export const snapshotLimit = 40 * 1024;
export const bytes = (value: string) => new TextEncoder().encode(value).length;
export type Ink = { color: number; width: number; points: number[] };
export type Playback = { track: string; playing: boolean; seconds: number };
type Content = { text: string; done: boolean };
export type Snapshot = {
  v: 1;
  mine: string;
  theirs: string;
  notes: Content[];
  plans: Content[];
  drawing: (Ink & { mine: boolean })[];
};
export type Action =
  | { kind: "mood"; value: string }
  | { kind: "gift"; value: (typeof gifts)[number] }
  | { kind: "add"; list: Collection; text: string }
  | { kind: "edit"; list: Collection; target: string; text: string }
  | { kind: "remove"; list: Collection; target: string }
  | { kind: "done"; target: string; value: boolean }
  | { kind: "stroke"; board: string; ink: Ink }
  | { kind: "undo"; target: string }
  | { kind: "clear" }
  | { kind: "music"; value: Playback }
  | { kind: "restore"; key: string; data: Snapshot };
export type Operation = {
  side: Side;
  seq: number;
  time: number;
  action: Action;
};
export type Row = Content & { id: string };
export type Line = Ink & { id: string; side: Side };

export function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function integer(v: unknown, max: number, min = 0): v is number {
  return (
    typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max
  );
}
export function token(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);
}
function ref(v: unknown): v is string {
  return typeof v === "string" && /^[ab]:[1-9]\d{0,4}(:\d{1,4})?$/.test(v);
}
function text(v: unknown): v is string {
  return typeof v === "string" && v.length <= textLimit && !!v.trim();
}
function mood(v: unknown): v is string {
  return typeof v === "string" && (v === "" || moods.includes(v));
}
export function ink(v: unknown): v is Ink {
  return (
    object(v) &&
    integer(v.color, inks.length - 1) &&
    integer(v.width, 20, 2) &&
    Array.isArray(v.points) &&
    v.points.length >= 2 &&
    v.points.length <= 2 * pointLimit &&
    v.points.length % 2 === 0 &&
    v.points.every((n) => integer(n, 1000))
  );
}
export function validSnapshot(v: unknown): v is Snapshot {
  return (
    object(v) &&
    Object.keys(v).length === 6 &&
    v.v === 1 &&
    mood(v.mine) &&
    mood(v.theirs) &&
    [v.notes, v.plans].every(
      (items) =>
        Array.isArray(items) &&
        items.length <= 1024 &&
        items.every(
          (item) =>
            object(item) &&
            Object.keys(item).length === 2 &&
            text(item.text) &&
            typeof item.done === "boolean",
        ),
    ) &&
    Array.isArray(v.drawing) &&
    v.drawing.length <= 1024 &&
    v.drawing.every(
      (d) =>
        object(d) &&
        Object.keys(d).length === 4 &&
        typeof d.mine === "boolean" &&
        ink(d),
    )
  );
}
export function seconds(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 40;
}
export function validAction(a: unknown): a is Action {
  if (!object(a)) return false;
  const list = a.list === "notes" || a.list === "plans";
  switch (a.kind) {
    case "mood":
      return mood(a.value);
    case "gift":
      return gifts.some((g) => g === a.value);
    case "add":
      return list && text(a.text);
    case "edit":
      return list && ref(a.target) && text(a.text);
    case "remove":
      return list && ref(a.target);
    case "done":
      return ref(a.target) && typeof a.value === "boolean";
    case "undo":
      return ref(a.target);
    case "clear":
      return true;
    case "stroke":
      return (a.board === "" || ref(a.board)) && ink(a.ink);
    case "music":
      return (
        object(a.value) &&
        typeof a.value.playing === "boolean" &&
        typeof a.value.track === "string" &&
        songs.includes(a.value.track) &&
        seconds(a.value.seconds)
      );
    case "restore":
      return (
        token(a.key) &&
        validSnapshot(a.data) &&
        bytes(JSON.stringify(a.data)) <= snapshotLimit
      );
    default:
      return false;
  }
}

export const other = (side: Side): Side => (side === "a" ? "b" : "a");

// A bounded per-session log makes reordering concurrent changes deterministic.
// A removal leaves no editable object. Only an add can allocate a fresh ID.
export function materialize(log: Operation[]) {
  const mood: Record<Side, string> = { a: "", b: "" };
  const items = {
    notes: new Map<string, Row>(),
    plans: new Map<string, Row>(),
  };
  const lines = new Map<string, Line>();
  let board = "";
  let lastGift: { side: Side; value: string; id: string } | undefined;
  let music = {
    track: songs[0],
    seconds: 0,
    playing: false,
    id: "",
    side: "a" as Side,
  };
  for (const { side, seq, action: a } of log) {
    const id = side + ":" + seq;
    switch (a.kind) {
      case "mood":
        mood[side] = a.value;
        break;
      case "gift":
        lastGift = { side, value: a.value, id };
        break;
      case "add":
        items[a.list].set(id, { id, text: a.text, done: false });
        break;
      case "edit": {
        const row = items[a.list].get(a.target);
        if (row) row.text = a.text;
        break;
      }
      case "done": {
        const row = items.plans.get(a.target);
        if (row) row.done = a.value;
        break;
      }
      case "remove":
        items[a.list].delete(a.target);
        break;
      case "stroke":
        if (a.board === board) lines.set(id, { ...a.ink, id, side });
        break;
      case "undo":
        if (lines.get(a.target)?.side === side) lines.delete(a.target);
        break;
      case "clear":
        lines.clear();
        board = id;
        break;
      case "music":
        music = {
          track: a.value.track,
          playing: a.value.playing,
          seconds: a.value.seconds,
          id,
          side,
        };
        break;
      case "restore": {
        const data = a.data;
        mood[side] = data.mine;
        mood[other(side)] = data.theirs;
        for (const list of ["notes", "plans"] as const) {
          items[list].clear();
          data[list].forEach(({ text, done }, index) => {
            const key = id + ":" + index;
            items[list].set(key, { id: key, text, done });
          });
        }
        board = id;
        lines.clear();
        data.drawing.forEach(({ color, width, points, mine }, index) => {
          const key = id + ":" + index;
          lines.set(key, {
            id: key,
            side: mine ? side : other(side),
            color,
            width,
            points,
          });
        });
      }
    }
  }
  return {
    mood,
    board,
    lastGift,
    music,
    notes: [...items.notes.values()],
    plans: [...items.plans.values()],
    lines: [...lines.values()],
  };
}

export type Shared = ReturnType<typeof materialize>;
export function snapshot(data: Shared, side: Side): Snapshot {
  const content = ({ text, done }: Row) => ({ text, done });
  return {
    v: 1,
    mine: data.mood[side],
    theirs: data.mood[other(side)],
    notes: data.notes.map(content),
    plans: data.plans.map(content),
    drawing: data.lines.map(({ color, width, points, side: author }) => ({
      color,
      width,
      points,
      mine: author === side,
    })),
  };
}
