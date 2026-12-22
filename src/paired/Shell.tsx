import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Button } from "../components/ui/button";
import { useViewport } from "../ui/navigation";
import { useAppearance, clearWallpaper } from "./ui/Appearance";
import { Frame, Welcome } from "./ui/Welcome";
import { takeInvite, remember } from "./ui/invitations";
import type { Session } from "./ui/contract";

// Keep chat, media, calls and shared activities off the first-run path.
// Load them together once paired. Switching tabs also works while offline.
const Paired = lazy(() =>
  import("./ui/Paired").catch(() => ({
    default: function Interrupted() {
      return (
        <Frame>
          <h1>Couldn’t open your space</h1>
          <p role="alert">
            Check your connection and reload Duet. Your pairing is saved on this
            device.
          </p>
          <Button onClick={() => location.reload()}>Reload Duet</Button>
        </Frame>
      );
    },
  })),
);

export function Shell({ pair }: { pair?: Session }) {
  useViewport();
  const [invitation, setInvite] = useState(takeInvite);
  const clear = useCallback(() => setInvite(undefined), []);
  const paired = pair?.status === "paired";
  const style = useAppearance(paired && !pair.unpairPending ? pair.pairId : "");
  useEffect(() => {
    function read() {
      const value = takeInvite();
      if (value !== undefined && !paired) setInvite(value);
    }
    window.addEventListener("hashchange", read);
    if (pair?.status === "new" || pair?.unpairPending) {
      remember();
      clearWallpaper();
    }
    if (paired || pair?.status === "waiting") clear();
    return () => window.removeEventListener("hashchange", read);
  }, [paired, pair?.status, pair?.unpairPending, clear]);
  return (
    <div className="app d-app">
      {paired && !pair.unpairPending ? (
        <Suspense
          fallback={
            <Frame>
              <p role="status">Opening your space…</p>
            </Frame>
          }
        >
          <Paired style={style} key={pair.pairId} pair={pair} />
        </Suspense>
      ) : (
        <Welcome pair={pair} invitation={invitation} clear={clear} />
      )}
    </div>
  );
}
