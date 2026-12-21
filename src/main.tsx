import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { Toaster } from "sonner";
import { Provider, useDuet } from "./model";
import { Chat } from "./Chat";
import {
  Profile,
  SettingsPanel,
  Menu,
  Actions,
  SearchPanel,
  Config,
  Schedule,
  Popups,
} from "./More";
import { Attach, Gallery, Preview, Record, Viewer } from "./Media";
import { Us, MusicRoom, Notes, Drawing, Mood, Affection } from "./Us";
import { Call, Calls } from "./Calls";
import "./index.css";
const views: Record<string, React.ComponentType> = {
  menu: Menu,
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
  affection: Affection,
  mood: Mood,
  notes: Notes,
  list: Notes,
  listen: MusicRoom,
  draw: Drawing,
  calls: Calls,
};
function App() {
  const { view, db, back, call } = useDuet();
  const [mini, miniaturize] = useState(false);
  const Overlay = views[view.name];
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog]"))
        back();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });
  useEffect(() => {
    const measure = () =>
      document.documentElement.style.setProperty(
        "--app-height",
        Math.round(window.visualViewport?.height ?? window.innerHeight) + "px",
      );
    window.visualViewport?.addEventListener("resize", measure);
    measure();
    return () => window.visualViewport?.removeEventListener("resize", measure);
  }, []);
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
      <div className="app" data-mini={mini}>
        <Chat mini={mini && view.name === "call"} />
        {["affection", "mood"].includes(view.name) && (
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
createRoot(document.getElementById("root")!).render(
  <Provider>
    <App />
  </Provider>,
);
