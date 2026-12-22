import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useDuet } from "../model";
import { toast } from "sonner";
import "./gestures.css";

type Gesture = "hug" | "kiss";
export function command(text: string): Gesture | undefined {
  const value = text.trim().toLowerCase();
  return value === "/hug" ? "hug" : value === "/kiss" ? "kiss" : undefined;
}
export function Suggestions({
  text,
  choose,
}: {
  text: string;
  choose: (text: string) => void;
}) {
  const value = text.trim().toLowerCase();
  if (!value.startsWith("/") || command(value)) return null;
  const options = ["/hug", "/kiss"].filter((s) => s.startsWith(value));
  if (!options.length) return null;
  return (
    <div className="gesture-choices">
      {options.map((s) => (
        <button key={s} type="button" onClick={() => choose(s)}>
          {s === "/hug" ? "🫂" : "💋"} {s}
        </button>
      ))}
    </div>
  );
}
export function useGestures(active: boolean, pc?: RTCPeerConnection) {
  const { db } = useDuet();
  const [queue, set] = useState<{ kind: Gesture; id: number }[]>([]);
  const [visible, show] = useState(!document.hidden);
  const channel = useRef<RTCDataChannel | null>(null);
  const seq = useRef(0);
  const enqueue = (g: Gesture) => {
    const item = { kind: g, id: ++seq.current };
    set((old) => (old.length < 4 ? [...old, item] : old));
  };
  useEffect(() => {
    const update = () =>
      show(!document.hidden && !document.querySelector('[role="dialog"]'));
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["role"],
    });
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      observer.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!pc) return;
    const c = pc.createDataChannel("duet-gestures-v1", {
      negotiated: true,
      id: 8,
    });
    channel.current = c;
    let last = -Infinity;
    c.onmessage = ({ data }) => {
      if (
        (data === "hug" || data === "kiss") &&
        performance.now() - last > 500
      ) {
        last = performance.now();
        enqueue(data);
      }
    };
    return () => {
      c.onmessage = null;
      c.close();
      channel.current = null;
      set([]);
    };
  }, [pc]);
  const current = active && visible ? queue[0] : undefined;
  const started = useRef(false);
  useEffect(() => {
    if (!current) return;
    if (!started.current && db.vibrate)
      navigator.vibrate?.(
        current.kind === "kiss" ? [28, 64, 28, 80, 35, 110, 40] : [65, 90, 155],
      );
    started.current = true;
    const timer = setTimeout(() => {
      started.current = false;
      set((q) => q.slice(1));
    }, 3000);
    return () => {
      clearTimeout(timer);
      if (db.vibrate) navigator.vibrate?.(0);
    };
  }, [current, db.vibrate]);
  function fire(g: Gesture) {
    if (pc) {
      try {
        if (channel.current?.readyState !== "open") throw Error();
        channel.current.send(g);
      } catch {
        toast.error("Gesture unavailable. Try again.");
        return false;
      }
    }
    enqueue(g);
    return true;
  }
  return {
    fire,
    effect: current ? <Burst key={current.id} kind={current.kind} /> : null,
  };
}
function Burst({ kind }: { kind: Gesture }) {
  const kisses = kind === "kiss";
  return (
    <div
      className={"gesture " + kind}
      role="status"
      aria-label={kisses ? "Kisses" : "Hug"}
    >
      <div aria-hidden="true" className="gesture-center">
        {kisses ? (
          "💋"
        ) : (
          <>
            <i>💗</i>
            <i>💗</i>
            <b>🫂</b>
          </>
        )}
      </div>
      {Array.from({ length: kisses ? 42 : 18 }, (_, i) => (
        <span
          aria-hidden="true"
          key={i}
          style={
            {
              left: 4 + ((i * 37) % 94) + "%",
              top: 7 + ((i * 47) % 89) + "%",
              fontSize:
                (kisses ? 24 + ((i * 13) % 37) : 17 + ((i * 7) % 20)) + "px",
              "--twist": ((i * 19) % 66) - 33 + "deg",
              animationDelay: i * (kisses ? 34 : 69) + 160 + "ms",
            } as CSSProperties
          }
        >
          {kisses ? "💋" : i % 3 ? "💕" : "✨"}
        </span>
      ))}
    </div>
  );
}
