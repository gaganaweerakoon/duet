// Only built in Playwright. The actual Shell mounts these components on the shared Pair.
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import "@/index.css";
import { Music } from "@/paired/Music";
import { Gestures, Mood, Together } from "@/paired/Together";
import type { Pair, Item } from "@/paired/together/events";

function App() {
  const [events, set] = useState<Item[]>([]);
  const [active, show] = useState(true);
  const [open, expand] = useState(false);
  const [connected, connect] = useState(true);
  const [paired, pairing] = useState(true);
  const pair: Pair = {
    pairId: "test",
    status: paired ? "paired" : "new",
    events,
    connected,
    online: true,
    now: () => Date.now() + 5000,
    send: (kind, data) => (window as any).sendEvent(kind, data),
    retry: async () => {
      throw Error();
    },
  };
  useEffect(() => {
    Object.assign(window, { receive: set, show, connect, pairing });
  }, []);
  return (
    <main className="mx-auto flex h-dvh max-w-lg flex-col">
      <Music pair={pair} open={open} onOpenChange={expand} />
      <div className="overflow-auto p-3 grid grid-cols-1 gap-4">
        <div className="flex gap-4 items-center">
          <Mood pair={pair} own />
          <Mood pair={pair} own={false} />
        </div>
        <Together pair={pair} onListen={() => expand(true)} />
      </div>
      <Gestures pair={pair} active={active} />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
