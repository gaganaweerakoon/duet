import { useEffect, useRef } from "react";
import type { Pair, Row } from "./model";

export function useReceipts(
  pair: Pair,
  rows: Row[],
  state: "read" | "delivered",
  active: boolean,
  root?: React.RefObject<HTMLElement | null>,
) {
  const sent = useRef(new Map<string, number>());
  const latest = useRef(pair);
  latest.current = pair;
  useEffect(() => {
    if (!active || !pair.connected) return;
    const eligible = rows.filter(
      (r) => !r.own && !r.deleted && !r.pending && !r.failed && !r[state],
    );
    if (!eligible.length) return;
    const visible = new Set<string>();
    const read = state === "read";
    const observer = read
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const key = (entry.target as HTMLElement).dataset.row!;
              if (
                entry.isIntersecting &&
                entry.intersectionRect.height >=
                  Math.min(24, entry.boundingClientRect.height)
              )
                visible.add(key);
              else visible.delete(key);
            }
          },
          { root: root?.current, threshold: [0, 0.05, 0.5] },
        )
      : undefined;
    if (observer)
      root?.current
        ?.querySelectorAll("[data-row]")
        .forEach((el) => observer.observe(el));
    const flush = () => {
      if (
        read &&
        (document.visibilityState !== "visible" ||
          !document.hasFocus() ||
          document.querySelector(
            '[aria-modal="true"],dialog[open]:not(.dc-mini)',
          ))
      )
        return;
      const now = Date.now();
      const ids = eligible
        .filter(
          (r) =>
            (!read || visible.has(r.id)) && (sent.current.get(r.id) ?? 0) < now,
        )
        .slice(0, 60)
        .map((r) => r.id);
      if (!ids.length) return;
      for (const key of ids) sent.current.set(key, now + 15000);
      void latest.current
        .send("receipt", { ids, state })
        .catch(() => ids.forEach((key) => sent.current.delete(key)));
    };
    const soon = setTimeout(flush, read ? 350 : 75);
    const timer = setInterval(flush, 1500);
    return () => {
      clearInterval(timer);
      clearTimeout(soon);
      observer?.disconnect();
    };
  }, [active, pair.connected, rows, state, root]);
}
