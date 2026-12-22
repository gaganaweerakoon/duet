import { InstallOption } from "./ui/Install";
import { Appearance } from "./ui/Appearance";
import { Storage, DevicePreview } from "./ui/Device";
import "./ui/settings.css";
import { useDuet } from "./model";
import { Page, Row, Drawer, Face } from "./common";
import { Switch } from "@/components/ui/switch";
import {
  Search,
  Settings,
  Image,
  Palette,
  LockKeyhole,
  Fingerprint,
  Bell,
  HardDrive,
  Smartphone,
  PhoneIncoming,
  PhoneCall,
  Radio,
  RotateCcw,
  WifiOff,
  MessageCircle,
  CalendarClock,
  ChevronRight,
  Vibrate,
} from "lucide-react";

export function Menu() {
  const { go, db, patch } = useDuet();
  const open = (s: string) => go(s, undefined, true);
  return (
    <Drawer title="Duet">
      <Row title="Live chat" icon={Radio} onClick={() => open("live")} />
      <Row title="Search chat" icon={Search} onClick={() => open("search")} />
      <Row title="Shared media" icon={Image} onClick={() => open("gallery")} />
      <Row
        title="Scheduled messages"
        icon={CalendarClock}
        detail={String(db.schedule.length)}
        onClick={() => open("schedule")}
      />
      <Row title="Calls" icon={PhoneCall} onClick={() => open("calls")} />
      <Row title="Settings" icon={Settings} onClick={() => open("settings")} />
      <div className="mt-3 bg-background rounded-2xl p-4">
        <div className="flex gap-2 items-center text-primary font-semibold">
          <img
            className="size-6"
            src={
              db.mode === "light"
                ? "/brand/symbol-primary.svg"
                : "/brand/symbol-reverse.svg"
            }
            alt=""
          />
          Prototype
        </div>
        <p className="text-sm text-muted-foreground mt-2">
          This sample chat stays in your browser. Open Live chat to connect two
          devices.
        </p>
        <div className="flex justify-between mt-4 text-sm items-center">
          Simulate offline
          <Switch
            aria-label="Simulate offline"
            checked={db.offline}
            onCheckedChange={(offline) => patch(() => ({ offline }))}
          />
        </div>
      </div>
    </Drawer>
  );
}
export { Actions, Popups, SearchPanel } from "./ui/Messages";

export { Profile } from "./ui/Profile";
export { Schedule } from "./ui/Schedule";

export function SettingsPanel() {
  const { db, go, patch } = useDuet();
  return (
    <Page title="Settings">
      <div className="stack settings-list">
        <button
          className="row settings-profile"
          data-focus="profile"
          onClick={() => go("profile")}
        >
          <Face className="size-[60px]" />
          <div className="grow min-w-0">
            <h2 className="truncate">{db.name}</h2>
            <p className="caption">Edit nickname and photo</p>
          </div>
          <ChevronRight size={20} className="text-muted-foreground shrink-0" />
        </button>
        <div className="contents">
          <Row
            icon={Palette}
            title="Appearance"
            detail={
              db.mode === "oled"
                ? "OLED"
                : db.mode === "dark"
                  ? "Dark"
                  : "Light"
            }
            onClick={() => go("appearance")}
          />
          <Row
            icon={Image}
            title="Wallpaper"
            detail={db.wall.charAt(0).toUpperCase() + db.wall.slice(1)}
            onClick={() => go("wallpaper")}
          />
          <Row icon={LockKeyhole} title="App lock" sub="Preview only">
            <Switch
              aria-label="App lock"
              checked={db.locked}
              onCheckedChange={(v) => {
                if (v) go("lock");
                else patch(() => ({ locked: false }));
              }}
            />
          </Row>
          <Row
            icon={Fingerprint}
            title="Verify devices"
            detail="Demo"
            onClick={() => go("verify")}
          />
          <Row icon={Bell} title="Notifications" sub="In-app only">
            <Switch
              aria-label="Notifications"
              checked={db.notifications}
              onCheckedChange={(v) => patch(() => ({ notifications: v }))}
            />
          </Row>
          <Row icon={Vibrate} title="Haptics">
            <Switch
              aria-label="Haptics"
              checked={db.vibrate}
              onCheckedChange={(v) => {
                patch(() => ({ vibrate: v }));
                if (v) navigator.vibrate?.(40);
              }}
            />
          </Row>
          <Row
            icon={HardDrive}
            title="Storage"
            detail="This browser"
            onClick={() => go("storage")}
          />
          <Row
            icon={Smartphone}
            title="Move to a new phone"
            sub="Preview only"
            onClick={() => go("transfer")}
          />
        </div>
        <InstallOption />
        <h3>Prototype</h3>
        <div className="contents">
          <Row icon={MessageCircle} title="Simulated replies">
            <Switch
              aria-label="Simulated replies"
              checked={db.autorespond}
              onCheckedChange={(v) => patch(() => ({ autorespond: v }))}
            />
          </Row>
          <Row icon={WifiOff} title="Simulate offline">
            <Switch
              aria-label="Simulate offline"
              checked={db.offline}
              onCheckedChange={(v) => patch(() => ({ offline: v }))}
            />
          </Row>
          <Row
            icon={PhoneIncoming}
            title="Try incoming call"
            onClick={() => go("call", { incoming: true })}
          />
          <Row
            icon={RotateCcw}
            title="Reset prototype"
            destructive
            onClick={() => go("reset")}
          />
        </div>
        <div className="py-5 grid justify-items-center gap-2 text-center">
          <img
            className="w-24"
            src={
              "/brand/lockup-" +
              (db.mode === "light" ? "primary" : "reverse") +
              ".svg"
            }
            alt="Duet"
          />
          <p className="caption">
            Local UI demo · No real calls, device lock or encryption
          </p>
        </div>
      </div>
    </Page>
  );
}
export function Config() {
  const { view } = useDuet();
  if (view.name === "storage") return <Storage />;
  if (view.name === "verify" || view.name === "lock") return <DevicePreview />;
  return <Appearance />;
}
