import { useEffect, useState, type ReactNode } from "react";
import {
  Camera,
  ChevronRight,
  HardDrive,
  Mic,
  Palette,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import { Button } from "../../components/ui/button";
import { Avatar, Profile, type Person } from "./Profile";
import { Appearance, type useAppearance } from "./Appearance";
import type { Session } from "./contract";
import type { Route } from "./navigation";

function Row({
  icon,
  title,
  note,
  onClick,
  danger,
}: {
  icon: ReactNode;
  title: string;
  note?: string;
  onClick?: () => void;
  danger?: boolean;
}) {
  const label = (
    <>
      {icon}
      <span className="d-grow">
        <strong dir="auto">{title}</strong>
        {note && <span className="d-snippet">{note}</span>}
      </span>
    </>
  );
  return onClick ? (
    <button
      data-return={title}
      className={"d-row" + (danger ? " d-danger" : "")}
      onClick={onClick}
    >
      {label}
      <ChevronRight size={18} />
    </button>
  ) : (
    <div className="d-row">{label}</div>
  );
}

function Permission({ camera = false }: { camera?: boolean }) {
  const [status, update] = useState("Checking…");
  useEffect(() => {
    let query: PermissionStatus | undefined,
      disposed = false;
    const read = () => {
      if (query)
        update(
          { granted: "Allowed", denied: "Blocked", prompt: "Ask when needed" }[
            query.state
          ],
        );
    };
    async function check() {
      if (!navigator.mediaDevices?.getUserMedia) {
        update("Unavailable in this browser");
        return;
      }
      try {
        query = await navigator.permissions.query({
          name: (camera ? "camera" : "microphone") as PermissionName,
        });
        if (disposed) return;
        query.addEventListener("change", read);
        read();
      } catch {
        if (!disposed) update("Check browser settings");
      }
    }
    void check();
    return () => {
      disposed = true;
      query?.removeEventListener("change", read);
    };
  }, [camera]);
  return (
    <Row
      title={camera ? "Camera" : "Microphone"}
      icon={camera ? <Camera /> : <Mic />}
      note={status}
    />
  );
}

function Storage() {
  const [usage, setUsage] = useState("Checking…");
  const [persistent, remember] = useState<boolean>();
  const [feedback, report] = useState("");
  const [asking, request] = useState(false);
  useEffect(() => {
    async function measure() {
      try {
        const { usage, quota } = await navigator.storage.estimate();
        const size = (n: number) =>
          (n / 1048576).toLocaleString(undefined, {
            maximumFractionDigits: 1,
          }) + " MB";
        setUsage(
          typeof usage === "number"
            ? size(usage) + " used" + (quota ? " of " + size(quota) : "")
            : "Usage unavailable",
        );
      } catch {
        setUsage("Usage unavailable");
      }
      try {
        if (typeof navigator.storage.persist === "function")
          remember(await navigator.storage.persisted());
      } catch {
        /* Unsupported or disabled. */
      }
    }
    void measure();
  }, []);
  async function keep() {
    request(true);
    try {
      const ok = await navigator.storage.persist();
      remember(ok);
      report(ok ? "" : "The browser did not grant persistent storage.");
    } catch {
      report("Storage permission is unavailable here.");
    } finally {
      request(false);
    }
  }
  return (
    <div className="d-options">
      <Row title="This site on this device" note={usage} icon={<HardDrive />} />
      <p>
        Estimates include all Duet data in this browser. Device access, queued
        changes, preferences and saved stickers use local storage.
      </p>
      <p>
        Clearing site data can lock you out of the pairing and erase unsent
        changes. End the pairing first if you’re leaving Duet.
      </p>
      {persistent === true ? (
        <p role="status">Persistent storage allowed</p>
      ) : (
        persistent === false && (
          <>
            <p className="d-caption">
              You can ask this browser to keep site data when storage is low.
              This does not create a backup.
            </p>
            <Button variant="outline" disabled={asking} onClick={keep}>
              Request persistent storage
            </Button>
          </>
        )
      )}
      {feedback && <p role="status">{feedback}</p>}
    </div>
  );
}

export function SettingsPage({
  screen,
  go,
  back,
  pair,
  me,
  partner,
  style,
}: {
  screen: Route;
  go: (r: Route) => void;
  back: () => void;
  pair: Session;
  me: Person;
  partner: Person;
  style: ReturnType<typeof useAppearance>;
}) {
  switch (screen) {
    case "Profile":
      return <Profile pair={pair} user={me} back={back} />;
    case "Partner":
      return (
        <div className="d-options">
          <Row title={partner.name} icon={<Avatar user={partner} />} />
          {pair.verification && (
            <>
              <div className="d-safety">
                Safety code<strong>{pair.verification}</strong>
              </div>
              <p>
                Compare this code on both devices over a trusted channel. If the
                codes don’t match, end the pairing.
              </p>
            </>
          )}
          <Row
            title="End pairing"
            icon={<Unlink />}
            danger
            onClick={() => go("Unpair")}
          />
        </div>
      );
    case "Appearance":
      return <Appearance style={style} />;
    case "Storage":
      return <Storage />;
    case "Permissions":
      return (
        <>
          <Permission camera />
          <Permission />
          <p className="d-caption">
            Duet asks for access when you start recording or make or answer a
            call. In Chrome, open the site controls beside the address, then
            Permissions. Check Chrome’s Android app permissions if access is
            still blocked.
          </p>
        </>
      );
    case "Settings":
      return (
        <>
          <Row
            title={me.name}
            note={
              me.delivery?.failed
                ? "Profile update failed · Retry"
                : me.delivery?.pending
                  ? "Profile update pending"
                  : "Edit profile and photo"
            }
            icon={<Avatar user={me} />}
            onClick={() => go("Profile")}
          />
          <Row
            title="Appearance"
            note={style.prefs.mode + " · " + style.prefs.wall}
            icon={<Palette />}
            onClick={() => go("Appearance")}
          />
          <Row
            title="Permissions"
            note="Camera and microphone"
            icon={<Mic />}
            onClick={() => go("Permissions")}
          />
          <Row
            title="Storage"
            note="Space and browser data"
            icon={<HardDrive />}
            onClick={() => go("Storage")}
          />
          <Row
            title="Paired with"
            note={partner.name}
            icon={<ShieldCheck />}
            onClick={() => go("Partner")}
          />
          <Row
            title="End pairing"
            icon={<Unlink />}
            danger
            onClick={() => go("Unpair")}
          />
        </>
      );
  }
  return null;
}
