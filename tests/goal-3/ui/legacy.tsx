import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { Toaster } from "sonner";
import { Provider, useDuet } from "../../../src/model";
import { Live } from "../../../src/live/Live";
import { wallpaperStyle } from "../../../src/ui/wallpaper";
import { Inbox } from "../../../src/ui/Inbox";
import { Chat } from "../../../src/Chat";
import {
  Profile,
  SettingsPanel,
  Menu,
  Actions,
  SearchPanel,
  Config,
  Schedule,
  Popups,
} from "../../../src/More";
import { Attach, Gallery, Preview, Record, Viewer } from "../../../src/Media";
import { Us, MusicRoom, Notes, Drawing, Mood } from "../../../src/Us";
import { Call, Calls } from "../../../src/Calls";
import { useBubblePan, useOverlayFocus, useViewport } from "../../../src/ui/navigation";
import { InstallProvider } from "../../../src/ui/Install";
import "../../../src/index.css";
import "../../../src/ui/compact.css";
const views: Record<string, React.ComponentType> = {
  menu: Menu,
  live: Live,
  search: SearchPanel,
  settings: SettingsPanel,
  profile: Profile,
  actions: Actions,
  delete: Popups,
  reset: Popups,
  info: Popups,
  transfer: Popups,
  appearance: Config,
  wallpaper: Config,
  verify: Config,
  lock: Config,
  storage: Config,
  schedule: Schedule,
  photos: Attach,
  camera: Attach,
  attach: Attach,
  stickers: Attach,
  gifs: Attach,
  preview: Preview,
  record: Record,
  gallery: Gallery,
  viewer: Viewer,
  us: Us,

  mood: Mood,
  notes: Notes,
  list: Notes,
  listen: MusicRoom,
  draw: Drawing,
  calls: Calls,
};
function App() {
  const { view, db, back, call, root } = useDuet();
  const [mini, miniaturize] = useState(false);
  const Overlay = views[view.name];
  useViewport();
  useBubblePan();
  useOverlayFocus(view.name);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !e.repeat &&
        !document.querySelector("[role=dialog]")
      )
        back();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });
  return (
    <>
      <div className="deskbrand">
        <img
          src={
            "/brand/lockup-" +
            (db.mode === "light" ? "primary" : "reverse") +
            ".svg"
          }
          alt="Duet"
        />
      </div>
      <div
        className="app"
        data-mini={mini}
        style={
          {
            "--live-wall": wallpaperStyle(db.wall).backgroundImage ?? "none",
            "--live-size": wallpaperStyle(db.wall).backgroundSize ?? "cover",
          } as React.CSSProperties
        }
      >
        <Chat mini={mini && view.name === "call"} />
        {(root === "inbox" || root === "schedule") && <Inbox />}
        {view.name === "mood" && (
          <div inert aria-hidden="true">
            <Us />
          </div>
        )}
        {Overlay && <Overlay key={view.name} />}
        {call && <Call onMini={miniaturize} />}
      </div>
      <Toaster
        position="top-center"
        theme={db.mode === "light" ? "light" : "dark"}
        duration={2400}
        toastOptions={{
          style: {
            fontFamily: "Geist, sans-serif",
            background: "var(--card)",
            color: "var(--foreground)",
            borderColor: "var(--border)",
          },
        }}
      />
    </>
  );
}
// Reserve the inbox entry before the initial document finishes loading.
// A reload can race an effect and commit to the wrong history entry.
if (location.hash === "#chat" && !history.state?.level) {
  history.replaceState({ level: 0 }, "", location.pathname + location.search);
  history.pushState({ level: 1 }, "", "#chat");
}
createRoot(document.getElementById("root")!).render(
  <InstallProvider>
    <Provider>
      <App />
    </Provider>
  </InstallProvider>,
);
