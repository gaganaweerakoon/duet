import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Check, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "../../../common";
import { inks, pointLimit, type Ink } from "./ink";
import type { Action, Shared, Side } from "./state";
type CanvasSession = {
  side: Side;
  remote: Side;
  busy: boolean;
  preview?: Ink | null;
  data: Pick<Shared, "board" | "lines">;
  sketch?(board: string, ink: Ink | null): void;
  act(action: Extract<Action, { kind: "stroke" | "clear" | "undo" }>): boolean;
};

type Pen = PointerEvent<SVGSVGElement>;
type Draft = { ink: Ink; pointer: number; board: string; last: number };
const names = ["Mint", "Charcoal", "Orange", "Rose", "Ocean", "Violet"];
const normalize = (n: number) =>
  Math.max(0, Math.min(1000, Math.round(n * 1000)));

// Keep a bounded polyline. Thin complete pairs, then append the exact endpoint.
function append(points: number[], x: number, y: number) {
  if (points.at(-2) === x && points.at(-1) === y) return;
  if (points.length >= pointLimit * 2) {
    for (let i = 0; i < pointLimit; i += 2) {
      points[i] = points[i * 2];
      points[i + 1] = points[i * 2 + 1];
    }
    points.length = pointLimit;
  }
  points.push(x, y);
}
function path(ink: Ink) {
  const [x, y, ...rest] = ink.points;
  return "M" + x + " " + y + (rest.length ? " L" + rest.join(" ") : " l0.01 0");
}
function Mark({ ink, author }: { ink: Ink; author: string }) {
  return (
    <path
      data-author={author}
      d={path(ink)}
      stroke={inks[ink.color]}
      strokeWidth={ink.width * 2.7}
    />
  );
}

export function Drawing({ session: s }: { session: CanvasSession }) {
  const { lines, board } = s.data;
  const own = lines.findLast((l) => l.side === s.side);
  const svg = useRef<SVGSVGElement>(null);
  const draft = useRef<Draft | null>(null);
  const [color, pick] = useState(0);
  const [width, weight] = useState(5);
  const [confirm, setConfirm] = useState(false);
  const [local, preview] = useState<Ink>();
  const stream = s.sketch ? s : undefined;
  useEffect(() => {
    const surface = svg.current!;
    const suppress = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    surface.addEventListener("touchstart", suppress, { passive: false });
    return () => {
      surface.removeEventListener("touchstart", suppress);
      if (draft.current) stream?.sketch?.(draft.current.board, null);
      draft.current = null;
    };
  }, [stream, board]);
  function move(e: Pen) {
    const active = draft.current;
    if (!active || active.pointer !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect();
    const collect = (p: React.PointerEvent | globalThis.PointerEvent) =>
      append(
        active.ink.points,
        normalize((p.clientX - r.left) / r.width),
        normalize((p.clientY - r.top) / r.height),
      );
    for (const p of e.nativeEvent.getCoalescedEvents?.() ?? []) collect(p);
    collect(e);
    preview({ ...active.ink });
    if (performance.now() - active.last >= 80) {
      active.last = performance.now();
      s.sketch?.(active.board, active.ink);
    }
  }
  function start(e: Pen) {
    if (draft.current || s.busy || confirm || e.button !== 0 || !e.isPrimary)
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draft.current = {
      ink: { color, width, points: [] },
      board,
      pointer: e.pointerId,
      last: -Infinity,
    };
    move(e);
  }
  function finish(e: Pen) {
    const active = draft.current;
    if (!active || active.pointer !== e.pointerId) return;
    if (e.type === "pointerup") move(e);
    draft.current = null;
    preview(undefined);
    if (
      e.type !== "pointerup" ||
      active.board !== s.data.board ||
      !s.act({ kind: "stroke", board: active.board, ink: active.ink })
    )
      s.sketch?.(active.board, null);
  }
  return (
    <>
      <svg
        ref={svg}
        viewBox="0 0 1000 1000"
        aria-label="Shared canvas"
        className="touch-none select-none w-full max-w-[min(420px,48dvh)] justify-self-center aspect-square rounded-xl border bg-white"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onContextMenu={(e) => e.preventDefault()}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {lines.map((l) => (
          <Mark
            ink={l}
            key={l.id}
            author={l.side === s.side ? "you" : "partner"}
          />
        ))}
        {s.preview && <Mark ink={s.preview} author="partner preview" />}
        {local && draft.current?.board === board && (
          <Mark ink={local} author="your preview" />
        )}
      </svg>
      <div className="grid grid-cols-6">
        {inks.map((hex, i) => (
          <button
            className="min-h-12 grid place-items-center"
            key={hex}
            aria-label={names[i] + " ink"}
            aria-pressed={color === i}
            onClick={() => pick(i)}
          >
            <span
              className="grid place-items-center text-white size-8 rounded-full"
              style={{ background: hex }}
            >
              {color === i && <Check size={18} />}
            </span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <label className="flex items-center min-w-0 grow gap-2 text-sm">
          <span className="shrink-0">Brush</span>
          <input
            aria-label="Brush width"
            className="us-seek w-full min-w-0 accent-primary h-12"
            style={{
              backgroundSize: ((width - 2) / 18) * 100 + "% 4px, 100% 4px",
            }}
            type="range"
            min="2"
            max="20"
            value={width}
            onChange={(e) => weight(+e.target.value)}
          />
        </label>
        <IconButton
          icon={Undo2}
          label="Undo my stroke"
          disabled={!own}
          onClick={() => own && s.act({ kind: "undo", target: own.id })}
        />
        <IconButton
          icon={Trash2}
          label="Clear shared canvas"
          disabled={!lines.length}
          onClick={() => setConfirm(true)}
        />
      </div>
      {confirm && (
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (s.act({ kind: "clear" })) setConfirm(false);
            }}
          >
            Clear for both
          </Button>
        </div>
      )}
      <p className="caption">
        Your strokes · {lines.filter((l) => l.side === s.side).length}　Partner
        · {lines.filter((l) => l.side === s.remote).length}
      </p>
    </>
  );
}
