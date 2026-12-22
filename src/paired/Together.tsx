import { useCallback, useState } from "react";
import { Smile } from "lucide-react";
import { moods, moodOf, type Pair } from "./together/events";
import { Drawer, Delivery } from "./together/ui";
export { Gestures } from "./together/Gestures";

export function Mood({ pair, own }: { pair: Pair; own: boolean }) {
  const current = moodOf(pair.events, own);
  const [open, set] = useState(false);
  const [error, fail] = useState(false);
  const [busy, saving] = useState(false);
  const close = useCallback(() => set(false), []);
  if (pair.status !== "paired") return null;
  if (!own)
    return current ? (
      <span
        role="img"
        className="text-lg"
        aria-label={"Partner mood · " + current}
        title={current}
      >
        {current.split(" ")[0]}
      </span>
    ) : null;
  async function choose(value: string) {
    fail(false);
    saving(true);
    try {
      await pair.send("mood", { v: 1, value });
      close();
    } catch {
      fail(true);
    } finally {
      saving(false);
    }
  }
  return (
    <>
      <button
        className="inline-flex items-center justify-center gap-2 min-h-11 min-w-11 text-primary"
        aria-label={"My mood · " + (current || "Set mood")}
        aria-haspopup="dialog"
        onClick={() => set(true)}
      >
        {current || (
          <>
            <Smile size={20} />
            Set mood
          </>
        )}
      </button>
      {open && (
        <Drawer title="My mood" close={close}>
          <div className="grid grid-cols-2 gap-2">
            {[...moods, ""].map((value) => (
              <button
                key={value}
                disabled={busy}
                type="button"
                className="rounded-xl text-left min-h-12 p-2 bg-muted aria-pressed:bg-outgoing aria-pressed:ring-1 ring-primary"
                aria-pressed={value === current}
                onClick={() => void choose(value)}
              >
                {value || "Clear mood"}
              </button>
            ))}
          </div>
          {error && <p role="alert">Couldn’t save your mood. Try again.</p>}
          <Delivery pair={pair} kind="mood" />
        </Drawer>
      )}
    </>
  );
}
