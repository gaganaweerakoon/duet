import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Phone,
  Settings,
  Unlink,
} from "lucide-react";
import { Toaster } from "sonner";
import { Button } from "../components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "../components/ui/sheet";
import { useViewport } from "../ui/navigation";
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
  useEffect(() => {
    function read() {
      const value = takeInvite();
      if (value !== undefined && !paired) setInvite(value);
    }
    window.addEventListener("hashchange", read);
    if (pair?.status === "new") remember();
    if (paired || pair?.status === "waiting") clear();
    return () => window.removeEventListener("hashchange", read);
  }, [paired, pair?.status, clear]);
  return (
    <div className="app d-app">
      {paired && !pair.unpairPending ? (
        <Paired key={pair.pairId} pair={pair} features={features} />
      ) : (
        <Welcome pair={pair} invitation={invitation} clear={clear} />
      )}
      <Toaster position="top-center" duration={2600} />
    </div>
  );
}

const tabs = [
  ["Chats", MessageCircle],
  ["Calls", Phone],
  ["Us", Heart],
  ["Settings", Settings],
] as const;
function Paired({ pair, features }: { pair: Session; features: Features }) {
  const [accepted, accept] = useState(() => verified(pair));
  const { Chat, Calls, preview, Music, Mood, Together, Gestures } = features;
  const { route, screen, go, back } = useRoutes();
  const [error, warn] = useState("");
  const [working, setWorking] = useState(false);
  const chat = screen === "Chat";
  const contact = chat || screen === "Calls";
  const partner = pair.partner || "Your partner";
  const presence = !pair.connected
    ? "Connection lost"
    : pair.online
      ? "Online"
      : "Offline";
  const active = route === "Chat";
  const summary = preview?.(pair.events);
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
            You’re offline. Access continues until the server confirms the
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
        <Button variant="outline" disabled={working} onClick={back}>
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
  const avatar = (
    <span className="d-avatar" aria-hidden="true">
      {Array.from(partner)[0]?.toLocaleUpperCase()}
    </span>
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
              {avatar}
              {mood}
            </span>
            <div className="d-grow">
              <h1 tabIndex={-1} dir="auto">
                {partner}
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
          Offline · Waiting to reconnect
        </div>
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
      <main className="d-chat" hidden={!chat}>
        {Chat ? (
          <Chat pair={pair} active={active} />
        ) : (
          <p className="d-empty">Chat is unavailable in this build.</p>
        )}
      </main>
      {!chat && (
        <main className="d-body" key={screen}>
          {(screen === "Chats" || screen === "Calls") && (
            <>
              {screen === "Chats" && <h2>Chats</h2>}
              <button className="d-row" onClick={() => go("Chat")}>
                <span className="d-face">
                  {avatar}
                  {mood}
                </span>
                <span className="d-grow">
                  <strong dir="auto">{partner}</strong>
                  <span className="d-snippet">
                    {screen === "Calls"
                      ? presence
                      : typeof summary === "string" && summary
                        ? summary
                        : "Start your conversation"}
                  </span>
                </span>
                <ChevronRight size={18} />
              </button>
            </>
          )}
          {screen === "Settings" && (
            <button className="d-row d-danger" onClick={() => go("Unpair")}>
              <Unlink />
              End pairing
            </button>
          )}
          {screen === "Us" &&
            (Together ? (
              <Together pair={pair} onListen={() => go("Music")} />
            ) : (
              <p>Shared activities are unavailable in this build.</p>
            ))}
        </main>
      )}
      {!chat && (
        <nav className="d-tabs" aria-label="Main">
          {tabs.map(([title, Icon]) => (
            <button
              key={title}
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
