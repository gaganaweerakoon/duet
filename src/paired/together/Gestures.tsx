import { useEffect, useRef, useState } from "react";
import { record, validItem, type Pair } from "./events";
import "./gestures.css";

type Gift = { id: string; kind: "hug" | "kiss"; own: boolean };
export function Gestures({ pair, active }: { pair: Pair; active: boolean }) {
  return pair.status === "paired" && !pair.unpairPending ? (
    <Effects key={pair.pairId} pair={pair} active={active} />
  ) : null;
}
function Effects({ pair, active }: { pair: Pair; active: boolean }) {
  const seen = useRef(new Set<string>());
  const waiting = useRef<Gift[]>([]);
  const [gift, show] = useState<Gift>();
  const [visible, set] = useState(!document.hidden);
  useEffect(() => {
    const change = () => set(!document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  useEffect(() => {
    const now = pair.now();
    for (const e of pair.events) {
      if (
        e?.kind !== "gesture" ||
        !validItem(e) ||
        e.pending ||
        seen.current.has(e.id) ||
        (e.expires !== undefined &&
          (!Number.isSafeInteger(e.expires) || e.expires <= now)) ||
        // A reload can redeliver still-live effects. Only animate events from this page lifetime.
        e.at < now - performance.now() ||
        e.at > now + 3000 ||
        now - e.at > 15000
      )
        continue;
      const d = e.data;
      if (!record(d) || (d.kind !== "hug" && d.kind !== "kiss")) continue;
      seen.current.add(e.id);
      if (seen.current.size > 512)
        seen.current.delete(seen.current.values().next().value!);
      waiting.current.push({ id: e.id, kind: d.kind, own: e.own });
      if (waiting.current.length > 8) waiting.current.shift();
    }
    if (!active || !visible) {
      if (gift) show(undefined);
      return;
    }
    if (!gift && waiting.current.length) show(waiting.current.shift());
  }, [active, visible, pair.events, gift]);
  useEffect(() => {
    if (!gift) return;
    const buzz =
      !gift.own && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vibrate = (pattern: VibratePattern) => {
      try {
        if (buzz) navigator.vibrate?.(pattern);
      } catch {
        /* Android policy can disallow haptics. */
      }
    };
    vibrate(gift.kind === "hug" ? 120 : [35, 50, 35]);
    const timer = setTimeout(() => show(undefined), 1900);
    return () => {
      clearTimeout(timer);
      vibrate(0);
    };
  }, [gift]);
  if (!gift || !visible || !active) return null;
  const kiss = gift.kind === "kiss";
  return (
    <div
      key={gift.id}
      role="status"
      className="duet-gift pointer-events-none fixed bottom-[12%] inset-x-0 mx-auto w-full max-w-md z-40 text-center"
    >
      <div aria-hidden className="relative text-5xl">
        {kiss ? "💋" : "🫂"}
        {kiss &&
          Array.from({ length: 12 }, (_, i) => (
            <span
              key={i}
              style={{
                left: 5 + i * 8 + "%",
                animationDelay: ((i * 73) % 440) + "ms",
              }}
            >
              💋
            </span>
          ))}
      </div>
      <span className="inline-block px-3 py-1 mt-2 rounded-full bg-card shadow-sm text-sm">
        {gift.own ? "You sent a " : "You got a "}
        {gift.kind}
      </span>
    </div>
  );
}
