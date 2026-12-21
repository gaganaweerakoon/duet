import { useEffect, useState } from "react";
import { get } from "idb-keyval";
import { useDuet } from "../model";

// A minimized call sits between chat and media routes. Unwind only those
// routes when sending so the existing call instance and its timer survive.
export const callLevels = new WeakMap<object, number>();

export function useFinishMedia() {
  const { call, home, back } = useDuet();
  const [destination, finish] = useState<"chat" | "stickers">();
  useEffect(() => {
    if (!destination) return;
    let active = true;
    // send/patch and finish render together. Let the provider's passive effect
    // enqueue its write, then queue a read on that same store. IndexedDB orders
    // it after the writer, so a reload as soon as chat appears won't race it.
    // The provider owns persistence errors and its session-only fallback.
    queueMicrotask(async () => {
      await get("duet-v1").catch(() => undefined);
      if (!active) return;
      if (destination === "stickers") {
        back();
        return;
      }
      const level = call && callLevels.get(call);
      const current = history.state?.level;
      if (level && current > level) history.go(level - current);
      else home();
    });
    return () => {
      active = false;
    };
  }, [destination]);
  return finish;
}
