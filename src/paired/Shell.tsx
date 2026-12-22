import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Heart, MessageCircle, Phone, Settings } from "lucide-react";
import { Toaster } from "sonner";
import { Button } from "../components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "../components/ui/sheet";
import { useViewport } from "../ui/navigation";
import { useAppearance, clearWallpaper, wallpaper } from "./ui/Appearance";
import { SettingsPage } from "./ui/Settings";
import { Avatar, person } from "./ui/Profile";
import { Thread } from "./ui/Home";
import { Brand, Verify, Welcome } from "./ui/Welcome";
import { takeInvite, explain } from "./ui/invitations";
import { useRoutes } from "./ui/navigation";
import type { Session, Features } from "./ui/contract";

type Props = { features: Features; pair?: Session };
const verificationKey = "duet.ui.confirmed";
function verified(pair: Session) {
  try {
    return (
      !!pair.pairId && localStorage.getItem(verificationKey) === pair.pairId
    );
  } catch {
    return false;
  }
}
function remember(id?: string) {
  try {
    if (id) localStorage.setItem(verificationKey, id);
    else localStorage.removeItem(verificationKey);
  } catch {
    /* Require confirmation again on reload. */
  }
}

export function Shell({ features, pair }: Props) {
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
        <Paired
          style={style}
          key={pair.pairId}
          pair={pair}
          features={features}
        />
      ) : (
        <Welcome pair={pair} invitation={invitation} clear={clear} />
      )}
      <Toaster
        theme={style.prefs.mode === "Light" ? "light" : "dark"}
        position="top-center"
        duration={2600}
      />
    </div>
  );
}

const tabs = [
  ["Chats", MessageCircle],
  ["Calls", Phone],
  ["Us", Heart],
  ["Settings", Settings],
] as const;
function Paired({
  pair,
  features,
  style,
}: {
  pair: Session;
  features: Features;
  style: ReturnType<typeof useAppearance>;
}) {
  const [accepted, accept] = useState(() => verified(pair));
  const { Chat, Calls, preview, Music, Mood, Together, Gestures } = features;
  const { route, screen, go, back } = useRoutes();
  const [error, warn] = useState("");
  const [working, setWorking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const [visible, show] = useState(!document.hidden);
  useEffect(() => {
    const view = () => show(!document.hidden);
    document.addEventListener("visibilitychange", view);
    return () => document.removeEventListener("visibilitychange", view);
  }, []);
  // A native incoming call takes priority over a pending confirmation.
  // Back out of the destructive prompt before the person answers.
  useEffect(() => {
    if (route !== "Unpair" || working) return;
    const ring = (e: Event) => {
      if ((e as CustomEvent).detail?.active) back();
    };
    window.addEventListener("duet:call", ring);
    return () => window.removeEventListener("duet:call", ring);
  }, [route, working, back]);
  const chat = screen === "Chat";
  const contact = chat || screen === "Calls";
  const partner = person(pair, false),
    me = person(pair, true);
  const tab = tabs.some(([title]) => title === screen);
  const presence = !pair.connected
    ? navigator.onLine
      ? "Reconnecting…"
      : "You’re offline"
    : pair.online
      ? "Online"
      : "Offline";
  const active = route === "Chat" && visible;

  async function unpair() {
    if (working || pair.busy) return;
    warn("");
    setWorking(true);
    try {
      await pair.unpair();
    } catch (e) {
      warn(explain(e));
    } finally {
      setWorking(false);
    }
  }
  const confirm = (
    <Sheet
      open={route === "Unpair"}
      onOpenChange={(open) => {
        if (!open && !working) back();
      }}
    >
      <SheetContent
        side="bottom"
        className="drawer d-sheet"
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          keep.current?.focus();
        }}
        onInteractOutside={(event) => {
          if (working) event.preventDefault();
        }}
      >
        <SheetTitle>End this pairing?</SheetTitle>
        <SheetDescription>
          Both phones will lose access to this conversation, shared files and
          notes. A new pairing starts empty. Copies saved outside Duet will
          remain.
        </SheetDescription>
        {!pair.connected && (
          <p>
            Access continues until you reconnect and the server confirms the
            request.
          </p>
        )}
        {(error || pair.error) && (
          <p role="alert">{error || explain(pair.error)}</p>
        )}
        <Button
          variant="destructive"
          onClick={unpair}
          disabled={working || pair.busy}
        >
          End pairing for both
        </Button>
        <Button ref={keep} variant="outline" disabled={working} onClick={back}>
          Keep pairing
        </Button>
      </SheetContent>
    </Sheet>
  );
  if (!accepted && pair.verification)
    return (
      <>
        <Verify
          pair={pair}
          confirm={() => {
            remember(pair.pairId);
            accept(true);
          }}
          decline={() => go("Unpair")}
        />
        {confirm}
      </>
    );
  const mood = Mood && <Mood pair={pair} own={false} />;
  return (
    <>
      <header className="d-header" data-contact={contact}>
        {screen !== "Chats" && (
          <button className="d-icon" aria-label="Back" onClick={back}>
            <ArrowLeft />
          </button>
        )}
        {chat ? (
          <>
            <span className="d-face">
              <Avatar user={partner} />
              {mood}
            </span>
            <div className="d-grow">
              <h1 tabIndex={-1} dir="auto">
                {partner.name}
              </h1>
              <p className="d-caption" role="status">
                {presence}
              </p>
            </div>
          </>
        ) : (
          <>
            <h1 tabIndex={-1} className="d-grow">
              {screen === "Chats" ? <Brand /> : screen}
            </h1>
            {screen === "Chats" && Mood && <Mood pair={pair} own />}
          </>
        )}
        <div className="d-actions">{Calls && <Calls pair={pair} />}</div>
      </header>
      {!pair.connected && !chat && (
        <div className="d-offline" role="status">
          {navigator.onLine
            ? "Waiting to reconnect"
            : "You’re offline · Waiting to reconnect"}
        </div>
      )}
      {pair.connected && pair.error && (
        <p className="d-offline" role="alert">
          {explain(pair.error)}
        </p>
      )}
      {Music && (
        <Music
          pair={pair}
          open={route === "Music"}
          onOpenChange={(open) =>
            open ? go("Music") : route === "Music" && back()
          }
        />
      )}
      <main className="d-chat" hidden={!chat} style={wallpaper(style)}>
        {Chat ? (
          <Chat pair={pair} active={active} />
        ) : (
          <p className="d-empty">Chat is unavailable in this build.</p>
        )}
      </main>
      {!chat && (
        <main className="d-body" key={screen} data-screen={screen}>
          {(screen === "Chats" || screen === "Calls") && (
            <Thread
              pair={pair}
              mood={mood}
              open={() => go("Chat")}
              partner={partner}
              preview={preview}
              calls={screen === "Calls"}
              presence={presence}
            />
          )}
          <SettingsPage
            screen={screen}
            go={go}
            back={back}
            me={me}
            partner={partner}
            pair={pair}
            style={style}
          />
          {screen === "Us" && Mood && (
            <div className="d-moods">
              <span className="d-face">
                <Avatar user={me} />
                <Mood pair={pair} own />
              </span>
              <span className="d-face d-us-partner">
                <span className="d-name" dir="auto">
                  {partner.name}
                </span>
                <Avatar user={partner} />
                {mood}
              </span>
            </div>
          )}
          {screen === "Us" &&
            (Together ? (
              <Together pair={pair} onListen={() => go("Music")} />
            ) : (
              <p>Shared activities are unavailable in this build.</p>
            ))}
        </main>
      )}
      {tab && (
        <nav className="d-tabs" aria-label="Main">
          {tabs.map(([title, Icon]) => (
            <button
              key={title}
              data-return={title}
              aria-current={screen === title ? "page" : undefined}
              onClick={() => go(title)}
            >
              <Icon size={22} />
              {title}
            </button>
          ))}
        </nav>
      )}
      {Gestures && <Gestures pair={pair} active={active} />}
      {confirm}
    </>
  );
}
