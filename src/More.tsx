import { useState, useRef } from "react";
import {
  useDuet,
  day,
  time,
  summary,
  type Msg,
  picture,
  saveBlob,
} from "./model";
import { Page, Row, Drawer, Face, IconButton } from "./common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Check,
  Pin,
  PinOff,
  Pencil,
  Info,
  Reply,
  Copy,
  Trash2,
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
  RotateCcw,
  WifiOff,
  MessageCircle,
  Camera,
  CalendarClock,
  Heart,
  ChevronRight,
  Vibrate,
} from "lucide-react";
import { toast } from "sonner";

export function Menu() {
  const { go, db, patch } = useDuet();
  const open = (s: string, v?: any) => go(s, v, true);
  return (
    <Drawer title="Duet">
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
          You’re chatting with a simulated partner. Messages and files stay in
          this browser. Use sample data only.
        </p>
        <div className="flex justify-between mt-4 text-sm items-center">
          Simulate offline
          <Switch
            aria-label="Simulate offline"
            checked={db.offline}
            onCheckedChange={(offline) => patch({ offline })}
          />
        </div>
      </div>
    </Drawer>
  );
}
export function Actions() {
  const { db, edit, go, home, patch, selectReply, selectEdit, view, focus } =
    useDuet();
  const m = db.msgs.find((x) => x.id === view.value)!;
  if (!m) return null;
  function begin(editing = false) {
    selectEdit(editing ? m.id : "");
    selectReply(editing ? "" : m.id);
    if (editing) patch({ draft: m.text });
    home();
    focus();
  }
  return (
    <Drawer title="Message">
      <div className="truncate mx-3 text-muted-foreground mb-3">
        {summary(m)}
      </div>
      <div className="flex justify-around py-1 bg-background rounded-full mb-3">
        {["❤️", "👍", "😂", "🥰", "🥹", "🔥", "🎉"].map((e) => (
          <button
            aria-label={"React " + e}
            aria-pressed={m.reaction === e}
            className="text-2xl w-11 h-11 rounded-full hover:scale-110 aria-pressed:bg-outgoing"
            key={e}
            onClick={() => {
              edit(m.id, { reaction: m.reaction === e ? undefined : e });
              home();
            }}
          >
            {e}
          </button>
        ))}
      </div>
      <Row icon={Reply} title="Reply" onClick={() => begin()} />
      {m.type === "text" && m.own && (
        <Row icon={Pencil} title="Edit" onClick={() => begin(true)} />
      )}
      {m.text && (
        <Row
          icon={Copy}
          title="Copy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(m.text);
              toast("Copied");
            } catch {
              toast("Clipboard unavailable");
            }
            home();
          }}
        />
      )}
      {!m.once && (
        <Row
          icon={db.pinned === m.id ? PinOff : Pin}
          title={db.pinned === m.id ? "Unpin" : "Pin"}
          onClick={() => {
            patch({ pinned: db.pinned === m.id ? "" : m.id });
            home();
          }}
        />
      )}
      <Row
        icon={Info}
        title="Message info"
        onClick={() => go("info", m, true)}
      />
      <Row
        icon={Trash2}
        title="Delete"
        destructive
        onClick={() => go("delete", m, true)}
      />
    </Drawer>
  );
}
export function Popups() {
  const { view, db, home, patch, back, reset } = useDuet();
  const m = view.value as Msg;
  const [title, desc] =
    view.name === "delete"
      ? [
          "Delete this message?",
          m.own
            ? "Remove this message from your phone or both sides of the demo conversation."
            : "Remove this message from your local conversation.",
        ]
      : view.name === "reset"
        ? [
            "Reset this prototype?",
            "All messages, notes, uploaded files and settings in this browser will be cleared. The sample chat will return.",
          ]
        : view.name === "info"
          ? ["Message info", summary(m)]
          : [
              "Move to a new phone",
              "The intended app pairs your new phone and transfers history directly. This browser prototype has no real device transfer or cloud backup.",
            ];
  function remove(both: boolean) {
    patch({
      msgs: db.msgs.filter((msg) => msg.id !== m.id),
      pinned: db.pinned === m.id ? "" : db.pinned,
    });
    home();
    toast(both ? "Deleted for both in the demo" : "Deleted for me");
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) back();
      }}
    >
      <DialogContent className="rounded-3xl bg-card sm:max-w-sm">
        <DialogTitle className="pr-3">{title}</DialogTitle>
        <DialogDescription className="max-h-24 overflow-auto break-words">
          {desc}
        </DialogDescription>
        {view.name === "info" && (
          <p className="capitalize">
            {day(m.at)} · {time(m.at)} · {m.own ? m.status : "Received"}
          </p>
        )}
        {view.name === "delete" && (
          <>
            <Button variant="destructive" onClick={() => remove(false)}>
              Delete for me
            </Button>
            {m.own && (
              <Button variant="outline" onClick={() => remove(true)}>
                Delete for both
              </Button>
            )}
          </>
        )}
        {view.name === "reset" && (
          <Button variant="destructive" onClick={reset}>
            Reset prototype
          </Button>
        )}
        <Button variant="secondary" onClick={back}>
          {["info", "transfer"].includes(view.name) ? "Done" : "Cancel"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
export function Profile() {
  const { db, go, patch } = useDuet();
  const [name, setName] = useState(db.name);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Page title="Profile">
      <div className="stack">
        <div className="flex flex-col items-center py-5">
          <button
            className="relative"
            aria-label="Change profile photo"
            onClick={() => ref.current?.click()}
          >
            <Face className="size-28" />
            <span className="absolute bottom-0 right-0 p-2 rounded-full bg-primary text-primary-foreground">
              <Camera size={18} />
            </span>
          </button>
          <input
            ref={ref}
            type="file"
            className="hidden"
            accept="image/*"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f)
                try {
                  patch({ avatar: await saveBlob(f) });
                } catch {
                  toast("Unable to save photo");
                }
            }}
          />
          <h2 className="mt-4 break-all">{db.name}</h2>
          <p className="text-muted-foreground mt-1">{db.partnerMood}</p>
        </div>
        <div className="surface flex items-center gap-3 p-3">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Nickname"
            maxLength={24}
          />
          <Button
            disabled={!name.trim() || name.trim() === db.name}
            onClick={() => {
              patch({ name: name.trim() });
              toast("Nickname saved");
            }}
          >
            Save
          </Button>
        </div>
        <div className="surface">
          <Row
            icon={Image}
            title="Shared media"
            onClick={() => go("gallery")}
          />
          <div className="flex gap-1 px-4 pb-4">
            {["bay", "dog", "sea", "flower"].map((i) => (
              <button className="flex-1" key={i} onClick={() => go("gallery")}>
                <img
                  src={picture(i)}
                  className="aspect-square object-cover rounded-lg"
                  alt={i}
                />
              </button>
            ))}
          </div>
        </div>
        <div className="surface">
          <Row icon={Heart} title="Us" onClick={() => go("us")} />
          <Row icon={Search} title="Search chat" onClick={() => go("search")} />
          <Row
            icon={Settings}
            title="Settings"
            onClick={() => go("settings")}
          />
        </div>
      </div>
    </Page>
  );
}
export function SearchPanel() {
  const { db, jump } = useDuet();
  const [q, set] = useState("");
  const matches = db.msgs
    .filter(
      (m) =>
        !m.once && summary(m).toLowerCase().includes(q.trim().toLowerCase()),
    )
    .reverse();
  return (
    <Page title="Search chat">
      <div className="stack">
        <Input
          placeholder="Search messages"
          aria-label="Search messages"
          autoFocus
          value={q}
          onChange={(e) => set(e.target.value)}
          className="bg-card"
        />
        <p className="caption">
          {q ? matches.length + " results" : "Recent messages"}
        </p>
        {!matches.length && <p>No messages found. Try another word.</p>}
        <div className="surface divide-y">
          {matches.map((m) => (
            <button
              key={m.id}
              className="w-full text-left p-4 hover:bg-muted"
              onClick={() => jump(m.id)}
            >
              <div className="text-xs text-muted-foreground">
                {m.own ? "You" : db.name} · {day(m.at)} {time(m.at)}
              </div>
              <div className="truncate mt-1">{summary(m)}</div>
            </button>
          ))}
        </div>
      </div>
    </Page>
  );
}
export function SettingsPanel() {
  const { db, go, patch } = useDuet();
  return (
    <Page title="Settings">
      <div className="stack">
        <button
          className="flex items-center text-left gap-4 px-2 py-3"
          onClick={() => go("profile")}
        >
          <Face className="size-16" />
          <div className="grow min-w-0">
            <h2 className="truncate">{db.name}</h2>
            <p className="caption">Edit nickname and photo</p>
          </div>
          <ChevronRight />
        </button>
        <div className="surface divide-y">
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
            detail={db.wall}
            onClick={() => go("wallpaper")}
          />
          <Row icon={LockKeyhole} title="App lock" sub="Preview only">
            <Switch
              aria-label="App lock"
              checked={db.locked}
              onCheckedChange={(v) => {
                patch({ locked: v });
                if (v) go("lock");
              }}
            />
          </Row>
          <Row
            icon={Fingerprint}
            title="Verify devices"
            onClick={() => go("verify")}
          />
          <Row icon={Bell} title="Notifications" sub="In-app alerts">
            <Switch
              aria-label="Notifications"
              checked={db.notifications}
              onCheckedChange={(v) => patch({ notifications: v })}
            />
          </Row>
          <Row icon={Vibrate} title="Haptics">
            <Switch
              aria-label="Haptics"
              checked={db.vibrate}
              onCheckedChange={(v) => {
                patch({ vibrate: v });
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
            onClick={() => go("transfer")}
          />
        </div>
        <h3>Prototype</h3>
        <div className="surface divide-y">
          <Row icon={MessageCircle} title="Simulated replies">
            <Switch
              aria-label="Simulated replies"
              checked={db.autorespond}
              onCheckedChange={(v) => patch({ autorespond: v })}
            />
          </Row>
          <Row icon={WifiOff} title="Simulate offline">
            <Switch
              aria-label="Simulate offline"
              checked={db.offline}
              onCheckedChange={(v) => patch({ offline: v })}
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
  const { view, db, patch, back, go } = useDuet();
  if (view.name === "storage")
    return (
      <Page title="Storage">
        <div className="stack">
          <h2>On this browser</h2>
          <p>
            {db.msgs.length} messages · {db.msgs.filter((m) => m.src).length}{" "}
            attachments
          </p>
          <p className="caption">
            Your changes and local files are saved in this browser’s IndexedDB.
            There is no backup. Use only test content.
          </p>
          <Button onClick={() => go("gallery")}>Review media</Button>
          <Button variant="outline" onClick={() => go("reset")}>
            Clear data and reset
          </Button>
        </div>
      </Page>
    );
  if (view.name === "verify" || view.name === "lock") {
    const lock = view.name === "lock";
    return (
      <Page title={lock ? "App lock" : "Pairing"}>
        <div className="stack text-center items-center my-auto">
          <img
            src={
              "/brand/symbol-" +
              (db.mode === "light" ? "primary" : "reverse") +
              ".svg"
            }
            alt="Duet"
            width={68}
          />
          <h2>{lock ? "Duet is locked" : "Verify your phones"}</h2>
          <p>
            {lock
              ? "Try the unlock screen without using a real fingerprint."
              : "Compare these numbers on both phones before you start chatting."}
          </p>
          {lock ? (
            <Fingerprint size={75} className="my-8 text-primary" />
          ) : (
            <div className="surface py-8 w-full">
              <p className="caption">Sample safety code</p>
              <p className="font-mono text-2xl mt-3">3801 6294 1743</p>
            </div>
          )}
          <p className="caption">
            Simulation only. This prototype has no device security.
          </p>
          <Button
            className="w-full"
            onClick={() => {
              toast(lock ? "Demo unlocked" : "Verification preview complete");
              back();
            }}
          >
            {lock ? "Simulate unlock" : "The codes match"}
          </Button>
          <Button variant="ghost" onClick={back}>
            Cancel
          </Button>
        </div>
      </Page>
    );
  }
  if (view.name === "wallpaper")
    return (
      <Page title="Wallpaper">
        <div className="stack">
          <div className="grid grid-cols-2 gap-3">
            {["Plain", "sea", "forest", "flower", "sun", "coast"].map((s) => (
              <button
                key={s}
                onClick={() => patch({ wall: s })}
                aria-pressed={db.wall === s}
                className="surface text-left border-2 border-transparent aria-pressed:border-primary"
              >
                <div
                  className="aspect-5/4 bg-background bg-cover bg-center"
                  style={
                    s !== "Plain"
                      ? { backgroundImage: "url(" + picture(s) + ")" }
                      : {}
                  }
                />
                <div className="flex p-3 capitalize items-center justify-between">
                  {s}
                  {db.wall === s && <Check size={18} />}
                </div>
              </button>
            ))}
          </div>
        </div>
      </Page>
    );
  return (
    <Page title="Appearance">
      <div className="stack">
        <div className="flex flex-col gap-3 p-5 border rounded-3xl">
          <span className="bg-card p-3 rounded-bubble rounded-bl-sm self-start">
            Did you get home?
          </span>
          <span className="bg-outgoing p-3 rounded-bubble rounded-br-sm self-end">
            Just walked in.
          </span>
        </div>
        <h3>Theme</h3>
        <div className="surface divide-y">
          {["light", "dark", "oled"].map((m) => (
            <button
              className="row capitalize"
              key={m}
              onClick={() => patch({ mode: m })}
              aria-pressed={db.mode === m}
            >
              <span className="grow text-left">
                {m === "oled" ? "OLED black" : m}
              </span>
              {db.mode === m && <Check className="text-primary" />}
            </button>
          ))}
        </div>
        <h3>Chat color</h3>
        <div className="flex gap-2">
          {["Mint", "Apricot", "Ocean", "Lilac"].map((a, i) => (
            <button
              onClick={() => patch({ accent: a })}
              key={a}
              className="text-sm flex-1 grid justify-items-center gap-2"
              aria-pressed={db.accent === a}
            >
              <span
                className="size-12 rounded-full grid place-items-center text-[#102F29]"
                style={{
                  background: ["#AAEBC9", "#FFAC83", "#ADDDF9", "#DBCDFF"][i],
                }}
              >
                {db.accent === a && <Check />}
              </span>
              {a}
            </button>
          ))}
        </div>
        <Button variant="outline" onClick={() => go("wallpaper")}>
          Choose wallpaper
        </Button>
      </div>
    </Page>
  );
}
export function Schedule() {
  const { db, patch, send, reply, selectReply, home } = useDuet();
  const val = new Date(Date.now() + 3600000);
  const [when, setWhen] = useState(
    new Date(val.getTime() - val.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16),
  );
  const [text, setText] = useState(db.draft);
  return (
    <Drawer title="Scheduled messages">
      <div className="p-2 grid gap-3">
        <Input
          placeholder="Message to schedule"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Input
          aria-label="Date and time"
          type="datetime-local"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
        />
        <p className="caption">
          In this demo, messages send while the preview is open or when you
          return.
        </p>
        <Button
          disabled={!text.trim() || !when}
          onClick={() => {
            const scheduled = +new Date(when);
            if (scheduled <= Date.now())
              return void toast("Choose a future time");
            send({ scheduled, text, reply: reply || undefined });
            selectReply("");
            patch({ draft: "" });
            home();
          }}
        >
          Schedule message
        </Button>
        {db.schedule.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between border-t pt-3"
          >
            <div className="min-w-0">
              <p className="truncate">{m.text}</p>
              <span className="caption">
                {new Date(m.scheduled!).toLocaleString()}
              </span>
            </div>
            <IconButton
              icon={Trash2}
              label="Cancel message"
              onClick={() =>
                patch({ schedule: db.schedule.filter((s) => s.id !== m.id) })
              }
            />
          </div>
        ))}
      </div>
    </Drawer>
  );
}
