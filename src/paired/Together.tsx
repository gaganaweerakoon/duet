import {
  ChevronRight,
  Headphones,
  ListChecks,
  NotebookPen,
  Paintbrush,
} from "lucide-react";
import { activities } from "./together/activities";
import { Entries } from "./together/Entries";
import { Drawing } from "@/live/features/us/Drawing";

import { useCallback, useMemo, useState } from "react";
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
  if (pair.status !== "paired" || pair.unpairPending) return null;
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
        {current ? (
          <span className="block max-w-[28vw] truncate">{current}</span>
        ) : (
          <>
            <Smile size={20} />
            Set mood
          </>
        )}
      </button>
      {!open &&
        pair.events.some((e) => e.kind === "mood" && e.own && e.failed) && (
          <span className="text-xs text-destructive">Retry mood</span>
        )}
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

const sections = {
  notes: { title: "Notes", Icon: NotebookPen },
  plans: { title: "Bucket list", Icon: ListChecks },
  drawing: { title: "Draw together", Icon: Paintbrush },
  music: { title: "Listen together", Icon: Headphones },
};
type Section = keyof typeof sections;
export function Together({
  pair,
  onListen,
}: {
  pair: Pair;
  onListen: () => void;
}) {
  return pair.status === "paired" && !pair.unpairPending ? (
    <Activities key={pair.pairId} pair={pair} onListen={onListen} />
  ) : null;
}
function Activities({ pair, onListen }: { pair: Pair; onListen: () => void }) {
  const [tab, open] = useState<Exclude<Section, "music">>();
  const close = useCallback(() => open(undefined), []);
  const [error, fail] = useState(false);
  const data = useMemo(() => activities(pair.events), [pair.events]);
  return (
    <section
      aria-label="Shared activities"
      className="grid grid-cols-1 bg-card rounded-2xl divide-y min-w-0"
    >
      {(Object.keys(sections) as Section[]).map((k) => {
        const { Icon, title } = sections[k];
        return (
          <button
            key={k}
            className="flex min-h-16 px-4 gap-3 items-center text-left"
            onClick={() => (k === "music" ? onListen() : open(k))}
          >
            <Icon size={22} className="text-primary shrink-0" />
            <span className="grow font-medium">{title}</span>
            {(k === "notes" || k === "plans") && data[k].length > 0 && (
              <span className="text-sm text-muted-foreground">
                {k === "plans"
                  ? data.plans.filter((p) => !p.done).length + " left"
                  : data.notes.length}
              </span>
            )}
            <ChevronRight
              size={18}
              className="text-muted-foreground shrink-0"
            />
          </button>
        );
      })}
      {tab && (
        <Drawer title={sections[tab].title} close={close}>
          <Delivery pair={pair} kind={tab} />
          {tab === "drawing" ? (
            <>
              {error && (
                <p role="alert">
                  Couldn’t save your drawing change. Try again.
                </p>
              )}
              <Drawing
                session={{
                  side: "a",
                  remote: "b",
                  data,
                  busy: false,
                  act(action) {
                    fail(false);
                    void pair
                      .send("drawing", { v: 1, ...action })
                      .catch(() => fail(true));
                    return true;
                  },
                }}
              />
            </>
          ) : (
            <Entries list={tab} pair={pair} items={data[tab]} />
          )}
        </Drawer>
      )}
    </section>
  );
}
