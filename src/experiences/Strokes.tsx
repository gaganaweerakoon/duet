import type { Stroke } from "../model";

export function Strokes({ strokes }: { strokes: Stroke[] }) {
  return (
    <>
      <rect width="360" height="400" fill="white" />
      {strokes.map(({ d, color, width }, i) => (
        <path
          key={i}
          d={d}
          stroke={color}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={width}
          fill="none"
        />
      ))}
    </>
  );
}
