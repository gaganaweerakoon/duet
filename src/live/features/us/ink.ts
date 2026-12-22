export const inks = [
  "#006849",
  "#102F29",
  "#E06934",
  "#C73872",
  "#297DCC",
  "#8866DD",
];

export const pointLimit = 400;

export type Ink = { color: number; width: number; points: number[] };

export function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function integer(v: unknown, max: number, min = 0): v is number {
  return (
    typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max
  );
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
