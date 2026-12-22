import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";

// A sheet can mount under the finger before Android synthesizes its click.
// Cancel only this release. Clear the listener on cancellation or a new tap.
function consumeRelease() {
  const controller = new AbortController();
  const options = { capture: true, passive: false, signal: controller.signal };
  const finish = () => controller.abort();
  document.addEventListener(
    "touchend",
    (e) => {
      if (e.cancelable) e.preventDefault();
      finish();
    },
    options,
  );
  for (const event of ["touchcancel", "touchstart"])
    document.addEventListener(event, finish, options);
}

type Gesture = {
  id: number;
  x: number;
  y: number;
  timer: number;
  mode: "tap" | "held" | "drag" | "cancelled";
  delta: number;
};

export function usePress(
  hold: () => void,
  options: {
    swipe?: () => void;
    tap?: () => void;
    disabled?: boolean;
  } = {},
) {
  const active = useRef<Gesture | null>(null);
  const blocked = useRef(false);
  const [offset, move] = useState(0);

  function cancel() {
    window.clearTimeout(active.current?.timer);
    active.current = null;
    move(0);
  }
  useEffect(() => {
    if (options.disabled) cancel();
    return () => window.clearTimeout(active.current?.timer);
  }, [options.disabled]);

  const handlers = {
    onPointerDown(e: PointerEvent) {
      cancel();
      blocked.current = false;
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        (e.target as Element).closest("input")
      )
        return;
      if (options.tap && e.pointerType === "mouse") e.preventDefault();
      const gesture: Gesture = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        delta: 0,
        mode: "tap",
        timer: window.setTimeout(
          () => {
            if (active.current !== gesture || gesture.mode !== "tap") return;
            gesture.mode = "held";
            blocked.current = true;
            if (e.pointerType === "touch") consumeRelease();
            hold();
          },
          options.tap ? 420 : 490,
        ),
      };
      active.current = gesture;
    },
    onPointerMove(e: PointerEvent) {
      const g = active.current;
      if (
        !g ||
        g.id !== e.pointerId ||
        g.mode === "held" ||
        g.mode === "cancelled"
      )
        return;
      const dx = e.clientX - g.x,
        dy = Math.abs(e.clientY - g.y);
      if (Math.hypot(dx, dy) < 10 && g.mode === "tap") return;
      window.clearTimeout(g.timer);
      blocked.current = true;
      if (
        !options.swipe ||
        e.pointerType === "mouse" ||
        dy > 36 ||
        (g.mode === "tap" && dy * 1.4 >= Math.abs(dx))
      ) {
        g.mode = "cancelled";
        move(0);
        return;
      }
      g.mode = "drag";
      g.delta = Math.max(-64, Math.min(64, dx));
      move(g.delta);
    },
    onPointerUp(e: PointerEvent) {
      const g = active.current;
      if (!g || e.pointerId !== g.id) return;
      cancel();
      if (g.mode === "drag" && Math.abs(g.delta) >= 46) {
        if (e.pointerType === "touch") consumeRelease();
        options.swipe?.();
      }
      // Chrome may suppress the click on the first tap after a swipe.
      if (options.tap && e.pointerType === "touch" && g.mode === "tap") {
        blocked.current = true;
        consumeRelease();
        options.tap();
      }
    },
    onPointerCancel: cancel,
    onPointerLeave(e: PointerEvent) {
      if (e.pointerType === "mouse") cancel();
    },
    onContextMenu(e: MouseEvent) {
      if ((e.target as Element).closest("input")) return;
      e.preventDefault();
      if (blocked.current && e.button !== 2) return;
      if (active.current) consumeRelease();
      cancel();
      blocked.current = true;
      hold();
    },
    onClickCapture(e: MouseEvent) {
      if (blocked.current && e.detail !== 0) {
        e.stopPropagation();
        e.preventDefault();
      }
      blocked.current = false;
    },
  };
  return { handlers, offset };
}
