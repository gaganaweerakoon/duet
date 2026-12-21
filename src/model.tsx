import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
} from "react";
import { get, set, clear, keys, del } from "idb-keyval";
import { toast } from "sonner";

export type Kind =
  | "text"
  | "photo"
  | "video"
  | "audio"
  | "file"
  | "sticker"
  | "call"
  | "round"
  | "art"
  | "song";
export type Msg = {
  id: string;
  at: number;
  own: boolean;
  text: string;
  type: Kind;
  src?: string;
  duration?: number;
  reply?: string;
  reaction?: string;
  edited?: boolean;
  once?: boolean;
  opened?: boolean;
  status?: "queued" | "sent" | "delivered" | "read";
  scheduled?: number;
  quality?: string;
  name?: string;
};
export type Payload = Partial<Omit<Msg, "id" | "at">>;
export const id = () => Math.random().toString(36).slice(2) + Date.now();
export const picture = (n: string) => "/images/" + n + ".jpg";
export const date = (days: number, h: number, m: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.setHours(h, m, 0, 0);
};
export function day(at: number) {
  return at >= date(0, 0, 0)
    ? "Today"
    : at >= date(1, 0, 0)
      ? "Yesterday"
      : new Date(at).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
        });
}
export const time = (at: number) =>
  new Date(at)
    .toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    })
    .replace(/^0/, "")
    .replace(/^:/, "0:");
export const clock = (s: number) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
export function summary(m?: Msg) {
  return m
    ? m.once
      ? "View once"
      : m.text ||
        m.name ||
        {
          audio: "Voice message",
          photo: "Photo",
          video: "Video",
          file: "Attachment",
          round: "Video message",
          art: "Drawing",
          song: "Music",
          call: "Call",
          text: "Message",
          sticker: "Sticker",
        }[m.type]
    : "Message removed";
}
export const library = [
  "bay",
  "dog",
  "sea",
  "flower",
  "fruit",
  "coffee",
  "night",
  "sun",
  "forest",
  "table",
  "waves",
  "coast",
];
export const stickerList = [
  ["🫶", "love"],
  ["🥹", "please"],
  ["😘", "kiss"],
  ["🥰", "sweet"],
  ["🌞", "sun"],
  ["🦦", "otter"],
  ["🍒", "cherry"],
  ["💋", "lips"],
  ["🎉", "party"],
  ["🌻", "flower"],
  ["🐥", "duck"],
  ["❤️", "heart"],
];
export const moods = [
  "☀️ Sunny",
  "☕ Cozy",
  "🌙 Sleepy",
  "🌻 Happy",
  "💭 Missing you",
  "💚 Loved",
  "🌧️ A bit low",
  "🎧 Focused",
];
function seed(): Msg[] {
  let n = 0;
  // Keep the sample thread in chronological order for early-morning testers.
  const lastTime = Math.min(date(0, 9, 40), Date.now());
  const sampleTime = (minutesAgo: number) =>
    Math.max(date(0, 0, 0), lastTime - minutesAgo * 60000);
  function m(
    d: number,
    h: number,
    min: number,
    text: string,
    own = false,
    p: Payload = {},
  ): Msg {
    return {
      id: "demo" + n++,
      at: d === 0 ? sampleTime(40 - min) : date(d, h, min),
      text,
      own,
      type: "text",
      status: "read",
      ...p,
    };
  }
  return [
    ...library
      .slice(1)
      .reverse()
      .map((v, i) =>
        m(12 - i, 14, 11, "", i % 2 === 0, { type: "photo", src: picture(v) }),
      ),
    m(1, 17, 10, "Found the playlist for our next road trip 🎶"),
    m(1, 17, 12, "Saltwater", true, { type: "song", src: "/saltwater.mp3" }),
    m(1, 17, 15, "I love this one", false, { reaction: "🥰" }),
    m(1, 17, 40, "Look at this! https://unsplash.com", true),
    m(1, 18, 32, "Voice call · 12:06", true, { type: "call" }),
    m(0, 9, 36, "Remember this beach?"),
    m(0, 9, 37, "Last summer", false, {
      type: "photo",
      src: picture("bay"),
      reaction: "❤️",
    }),
    m(0, 9, 38, "The one with the tiny café?", true),
    m(0, 9, 39, "", false, { type: "audio", src: "/shore.mp3", duration: 18 }),
    m(0, 9, 40, "Let’s go back this weekend.", true),
  ];
}
function initial() {
  return {
    msgs: seed(),
    name: "Mira",
    avatar: picture("face3"),
    mode: "light",
    wall: "Plain",
    accent: "Mint",
    pinned: "",
    mood: "☕ Cozy",
    partnerMood: "☀️ Sunny",
    draft: "",
    autorespond: true,
    offline: false,
    locked: false,
    notifications: true,
    vibrate: true,
    mirrored: false,
    callQuality: "Adaptive",
    stickers: [] as string[],
    notes: [
      {
        id: id(),
        text: "I saved you the window seat. As always.",
        own: false,
        at: date(1, 9, 10),
      },
    ],
    list: [
      "Watch the sunrise by the sea",
      "Learn to make fresh pasta",
      "Find our favorite beach again",
      "Try that little coffee shop",
    ].map((text, i) => ({ text, id: id(), done: i === 3 })),
    drawing: [] as Stroke[],
    schedule: [] as Msg[],
  };
}
export type Stroke = { d: string; color: string; width: number };
export type DB = ReturnType<typeof initial>;
type View = { name: string; value?: any };
type Data = {
  call?: View;
  db: DB;
  patch: (p: Partial<DB> | ((d: DB) => Partial<DB>)) => void;
  send: (p: Payload) => void;
  edit: (key: string, p: Payload) => void;
  view: View;
  go: (name: string, value?: any, replace?: boolean) => void;
  back: () => void;
  home: () => void;
  jump: (key: string) => void;
  reply: string;
  selectReply: (key: string) => void;
  editing: string;
  selectEdit: (key: string) => void;
  typing: boolean;
  reset: () => void;
  focus: () => void;
};
const Context = createContext<Data>(null!);
export const useDuet = () => useContext(Context);
export async function saveBlob(b: Blob) {
  const key = "blob-" + id();
  try {
    await set(key, b);
    return key;
  } catch {
    throw Error("Could not save to this browser. Check storage and try again.");
  }
}
export function useSrc(src = "") {
  const [value, setValue] = useState<{ src: string; url: string }>();
  useEffect(() => {
    if (!src.startsWith("blob-")) return;
    let live = true,
      url = "";
    get<Blob>(src)
      .then((b) => {
        if (b && live) {
          url = URL.createObjectURL(b);
          setValue({ src, url });
        }
      })
      .catch(() => toast.error("Media unavailable"));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);
  return src.startsWith("blob-")
    ? value?.src === src
      ? value.url
      : undefined
    : src || undefined;
}
export function Provider({ children }: { children: React.ReactNode }) {
  const [db, setDB] = useState(initial),
    [loaded, load] = useState(false);
  const [views, nav] = useState<View[]>([]),
    [typing, type] = useState(false);
  const [reply, selectReply] = useState(""),
    [editing, selectEdit] = useState("");
  const latest = useRef(db),
    timer = useRef(0),
    count = useRef(0);
  latest.current = db;
  const patch: Data["patch"] = (p) =>
    setDB((d) => ({ ...d, ...(typeof p === "function" ? p(d) : p) }));
  const edit: Data["edit"] = (key, p) =>
    patch((d) => ({
      msgs: d.msgs.map((m) => (m.id === key ? { ...m, ...p } : m)),
    }));
  const focus = () =>
    setTimeout(() => document.getElementById("message")?.focus(), 70);
  useEffect(() => {
    get<DB>("duet-v1")
      .then((saved) => {
        if (saved) setDB({ ...initial(), ...saved });
      })
      .catch(() =>
        toast("Storage unavailable. Changes will last for this session."),
      )
      .finally(() => load(true));
    history.replaceState({ level: 0 }, "");
    const pop = () => nav((v) => v.slice(0, history.state?.level ?? 0));
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    set("duet-v1", db).catch(() =>
      toast.error("Browser storage is full. Changes may not persist.", {
        id: "storage",
      }),
    );
  }, [db, loaded]);
  useLayoutEffect(() => {
    const h = document.documentElement;
    h.classList.toggle("dark", db.mode !== "light");
    h.dataset.oled = String(db.mode === "oled");
    h.dataset.accent = db.accent;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        getComputedStyle(h).getPropertyValue("--card").trim(),
      );
  }, [db.mode, db.accent]);
  const call = views.find((v) => v.name === "call");
  const go: Data["go"] = (name, value, replace = false) => {
    if (call && name === "call") {
      toast("Return to the active call using the call timer.");
      return;
    }
    if (["call", "listen", "record", "viewer"].includes(name))
      document.querySelectorAll("audio").forEach((el) => el.pause());
    const v = { name, value };
    if (!replace || !views.length)
      history.pushState({ level: views.length + 1 }, "");
    nav((old) => [...(replace ? old.slice(0, -1) : old), v]);
  };
  function back() {
    if (views.length) history.back();
  }
  function home() {
    if (views.length) {
      history.go(-views.length);
      nav([]);
    }
  }
  function jump(key: string) {
    home();
    setTimeout(() => {
      const el = document.getElementById(key);
      if (!el) {
        toast("Message no longer available");
        return;
      }
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 1700);
    }, 140);
  }
  function respond(m: Msg) {
    clearTimeout(timer.current);
    type(false);
    if (
      !latest.current.autorespond ||
      latest.current.offline ||
      ["call", "song"].includes(m.type)
    )
      return;
    timer.current = window.setTimeout(() => {
      if (!latest.current.autorespond || latest.current.offline) return;
      type(true);
      timer.current = window.setTimeout(() => {
        type(false);
        if (!latest.current.autorespond || latest.current.offline) return;
        const text = /love you/i.test(m.text)
          ? "Love you too 💚"
          : /^(hey|hi|hello)\b/i.test(m.text)
            ? "Hi you ☀️"
            : m.type === "photo"
              ? "That’s my new favorite photo 🥹"
              : m.type === "art"
                ? "I’m keeping this one 💚"
                : m.type === "audio"
                  ? "Just listened 🎧"
                  : m.text.endsWith("?")
                    ? "Yes! Let’s do it."
                    : [
                        "That made me smile 💚",
                        "Tell me more!",
                        "I was just thinking about you",
                        "You know me so well ☺️",
                        "Can’t wait to see you",
                      ][count.current++ % 5];
        patch((d) => ({
          msgs: [
            ...d.msgs,
            { id: id(), own: false, text, at: Date.now(), type: "text" },
          ],
        }));
        if (
          latest.current.notifications &&
          document.querySelector(".chat[inert]")
        )
          toast(latest.current.name, { description: text });
      }, 1500);
    }, 1400);
  }
  function send(p: Payload) {
    const m: Msg = {
      id: id(),
      type: "text",
      own: true,
      text: "",
      at: Date.now(),
      ...p,
      status: db.offline ? "queued" : "sent",
    };
    if (m.scheduled) {
      patch((d) => ({ schedule: [...d.schedule, m] }));
      toast("Scheduled on this device");
      return;
    }
    patch((d) => ({ msgs: [...d.msgs, m] }));
    respond(m);
  }
  useEffect(() => {
    if (!loaded) return;
    const interval = setInterval(() => {
      const d = latest.current,
        now = Date.now();
      if (d.offline) return;
      const due = d.schedule.filter((m) => m.scheduled! <= now);
      let changed = due.length > 0;
      const next = d.msgs.map((m) => {
        if (!m.own || m.status === "read") return m;
        const status: Msg["status"] =
          m.status === "queued"
            ? "sent"
            : now - m.at > 1650
              ? "read"
              : now - m.at > 650
                ? "delivered"
                : "sent";
        if (status !== m.status) {
          changed = true;
          return { ...m, status, at: m.status === "queued" ? now : m.at };
        }
        return m;
      });
      if (changed)
        patch({
          msgs: [
            ...next,
            ...due.map((m) => ({
              ...m,
              scheduled: undefined,
              at: now,
              status: "sent" as const,
            })),
          ],
          schedule: d.schedule.filter((m) => !due.includes(m)),
        });
    }, 320);
    return () => clearInterval(interval);
  }, [loaded]);
  const reset = () => {
    clearTimeout(timer.current);
    type(false);
    selectEdit("");
    selectReply("");
    clear().catch(() => {});
    setDB(initial());
    home();
    toast("Sample conversation restored");
  };
  useEffect(() => {
    if (!loaded) return;
    // Clean up discarded local files between visits.
    const keep = new Set([
      db.avatar,
      ...db.msgs.map((m) => m.src),
      ...db.stickers,
    ]);
    keys()
      .then((list) =>
        list.forEach((k) => {
          if (typeof k === "string" && k.startsWith("blob-") && !keep.has(k))
            void del(k);
        }),
      )
      .catch(() => {});
  }, [loaded]);
  if (!loaded)
    return (
      <div className="grid h-dvh place-items-center">
        <img width="140" src="/brand/lockup-primary.svg" alt="Duet" />
      </div>
    );
  return (
    <Context.Provider
      value={{
        db,
        patch,
        edit,
        send,
        call,
        view: views.at(-1) ?? { name: "chat" },
        go,
        back,
        home,
        jump,
        reply,
        selectReply,
        editing,
        selectEdit,
        typing,
        reset,
        focus,
      }}
    >
      {children}
    </Context.Provider>
  );
}
