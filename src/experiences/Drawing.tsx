import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Check, Redo2, Send, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton, Page } from "../common";
import { saveBlob, useDuet, type Stroke } from "../model";
import { Strokes } from "./Strokes";

const inks = [
  ["Mint", "#006849"],
  ["Charcoal", "#102F29"],
  ["Orange", "#E06934"],
  ["Rose", "#C73872"],
  ["Ocean", "#297DCC"],
  ["Violet", "#8866DD"],
];

type PenEvent = PointerEvent<SVGSVGElement>;

function point(e: PenEvent) {
  // Invert the current viewBox transform, including any letterboxing.
  const inverse = e.currentTarget.getScreenCTM()!.inverse();
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse);
  return p.x.toFixed(1) + " " + p.y.toFixed(1);
}

function encode(strokes: Stroke[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 800;
  const context = canvas.getContext("2d");
  if (!context) throw Error("This browser can’t export the drawing.");
  context.scale(2, 2);
  context.fillStyle = "white";
  context.fillRect(0, 0, 360, 400);
  context.lineCap = context.lineJoin = "round";
  for (const { d, width, color } of strokes) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke(new Path2D(d));
  }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(Error("Couldn’t create the PNG. Try again.")),
      "image/png",
    );
  });
}

export function Drawing() {
  const { db, patch, send, home, reply, selectReply } = useDuet();
  const [color, pick] = useState(inks[0][1]);
  const [width, weight] = useState(5);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const live = useRef(true);
  const current = useRef<{ pointer: number; stroke: Stroke } | null>(null);
  const paper = useRef<SVGSVGElement>(null);
  const preview = useRef<SVGPathElement>(null);
  // Pointer events can arrive faster than a render. Export the same snapshot
  // committed on pointerup, without waiting for the SVG's next paint.
  const snapshot = useRef(db.drawing);
  useLayoutEffect(() => {
    // Chromium may suppress the tap after a fling, even with touch-action:
    // none. Only the drawing surface consumes the native touch gesture.
    const surface = paper.current!;
    const drawOnly = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    surface.addEventListener("touchstart", drawOnly, { passive: false });
    live.current = true;
    return () => {
      surface.removeEventListener("touchstart", drawOnly);
      live.current = false;
    };
  }, []);

  function commit(strokes: Stroke[], undone: Stroke[] = []) {
    snapshot.current = strokes;
    patch(() => ({ drawing: strokes }));
    setRedo(undone);
    setError("");
  }

  function start(e: PenEvent) {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      current.current ||
      busy.current ||
      confirming
    )
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const stroke = { d: "M" + point(e) + " l0.01 0", width, color };
    current.current = { pointer: e.pointerId, stroke };
    preview.current!.setAttribute("d", stroke.d);
  }
  function move(e: PenEvent) {
    const active = current.current;
    if (active?.pointer !== e.pointerId) return;
    active.stroke.d += " L" + point(e);
    preview.current!.setAttribute("d", active.stroke.d);
  }
  function finish(e: PenEvent) {
    const active = current.current;
    if (active?.pointer !== e.pointerId) return;
    if (e.type === "pointerup") move(e);
    current.current = null;
    preview.current!.removeAttribute("d");
    commit([...snapshot.current, active.stroke]);
  }

  async function share() {
    if (busy.current || current.current || !snapshot.current.length) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const png = await encode(snapshot.current);
      if (!live.current) return;
      const key = await saveBlob(png);
      if (!live.current) return;
      send({ type: "art", src: key, reply: reply || undefined });
      if (reply) selectReply("");
      home();
    } catch (err) {
      if (!live.current) return;
      busy.current = false;
      setSaving(false);
      setError(
        err instanceof Error ? err.message : "Couldn’t save. Try again.",
      );
    }
  }
  const empty = !db.drawing.length;
  const locked = saving || confirming;
  return (
    <Page
      title="Draw together"
      bodyClass="experiences"
      right={
        <>
          <IconButton
            icon={Undo2}
            label="Undo"
            disabled={locked || empty}
            onClick={() => {
              const strokes = snapshot.current;
              if (!current.current && strokes.length)
                commit(strokes.slice(0, -1), [...redo, strokes.at(-1)!]);
            }}
          />
          <IconButton
            icon={Redo2}
            label="Redo"
            disabled={locked || !redo.length}
            onClick={() => {
              if (!current.current && redo.length)
                commit([...snapshot.current, redo.at(-1)!], redo.slice(0, -1));
            }}
          />
        </>
      }
    >
      <div className="us-drawing">
        <svg
          ref={paper}
          className="us-paper touch-none select-none"
          width="360"
          height="400"
          viewBox="0 0 360 400"
          aria-label="Drawing canvas"
          aria-disabled={locked}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onLostPointerCapture={finish}
          onPointerCancel={finish}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Strokes strokes={db.drawing} />
          <path
            ref={preview}
            stroke={color}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
        <div className="w-full min-w-0">
          <fieldset
            disabled={locked}
            className="grid grid-cols-6 items-center"
            aria-label="Ink color"
          >
            {inks.map(([name, hex]) => (
              <button
                key={hex}
                className="h-12 rounded-full grid place-items-center"
                aria-label={name + " ink"}
                aria-pressed={color === hex}
                onClick={() => pick(hex)}
              >
                <span
                  className="rounded-full size-8 grid place-items-center border border-black/10"
                  style={{ backgroundColor: hex }}
                >
                  {color === hex && (
                    <Check size={19} color="white" strokeWidth={3} />
                  )}
                </span>
              </button>
            ))}
          </fieldset>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-3 grow min-w-0">
              <span className="w-20 shrink-0 text-sm font-medium tabular-nums">
                Brush · {width}
              </span>
              <input
                disabled={locked}
                className="us-seek h-12 w-full min-w-0 accent-primary"
                style={{
                  backgroundSize: ((width - 2) / 18) * 100 + "% 4px, 100% 4px",
                }}
                type="range"
                aria-label="Brush width"
                min="2"
                max="20"
                value={width}
                onChange={(e) => weight(+e.target.value)}
              />
            </label>
            <IconButton
              label="Clear canvas"
              icon={Trash2}
              disabled={locked || empty}
              onClick={() => {
                if (!current.current) setConfirming(true);
              }}
            />
          </div>
          <p
            className="text-muted-foreground text-center text-sm my-2"
            role="status"
          >
            {confirming
              ? "Clear all strokes?"
              : saving
                ? "Saving PNG…"
                : "Local canvas · Only you can draw"}
          </p>
          {error && (
            <p
              role="alert"
              className="text-destructive text-sm mb-2 wrap-anywhere"
            >
              {error}
            </p>
          )}
          {confirming ? (
            <div
              className="grid grid-cols-2 gap-2"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setConfirming(false);
                }
              }}
            >
              <Button
                variant="secondary"
                autoFocus
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  commit([]);
                  setConfirming(false);
                }}
              >
                Clear all
              </Button>
            </div>
          ) : (
            <Button
              className="w-full"
              disabled={empty || saving}
              onClick={share}
            >
              <Send />
              {saving ? "Saving…" : "Send drawing"}
            </Button>
          )}
        </div>
      </div>
    </Page>
  );
}
