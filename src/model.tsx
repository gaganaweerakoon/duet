import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
} from "react";
import {
  get,
  set,
  clear,
  keys,
  del,
  createStore,
  promisifyRequest,
} from "idb-keyval";
import { toast } from "sonner";
import { nextEvent, pendingFor, reconcile } from "./messaging/delivery";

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
  sentAt?: number;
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
  const value = new Date(at);
  const key = value.setHours(0, 0, 0, 0);
  if (key === date(0, 0, 0)) return "Today";
  if (key === date(1, 0, 0)) return "Yesterday";
  return value.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year:
      value.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
  });
}
const timestamp = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const time = (at: number) =>
  timestamp.format(at).replace(/^0(?=[1-9])/, "");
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
        }[m.type] ||
        "Unsupported message"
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
    wall: "Stars & flowers",
    wallChosen: false,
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
export type DB = ReturnType<typeof initial> & {
  draftReply?: string;
  draftEdit?: string;
  savedDraft?: { draft: string; draftReply?: string };
  pendingReply?: { id: string; at: number };
};
type View = { name: string; value?: any };
type Data = {
  call?: View;
  db: DB;
  patch: (p: Partial<DB> | ((d: DB) => Partial<DB>)) => void;
  send: (p: Payload) => void;
  edit: (key: string, p: Payload) => void;
  root: string;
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
  recording?: boolean;
  reset: () => void;
  focus: () => void;
};
// Reuse the original idb-keyval database for the isolated legacy entry.
const localStore = createStore("keyval-store", "keyval");
const Context = createContext<Data>(null!);
export const useDuet = () => useContext(Context);
export async function saveBlob(b: Blob) {
  const key = "blob-" + id();
  try {
    await set(key, b, localStore);
    return key;
  } catch {
    throw Error("Could not save to this browser. Check storage and try again.");
  }
}
function localUrl(src: string) {
  if (!src) return;
  try {
    const url = new URL(src, location.href);
    if (
      url.origin === location.origin &&
      (url.protocol === location.protocol || url.protocol === "blob:")
    )
      return src;
  } catch {
    return;
  }
}

export function useMediaSource(src = "") {
  const [value, setValue] = useState<{ src: string; url?: string }>();
  const stored = src.startsWith("blob-");
  useEffect(() => {
    if (!stored) return;
    let live = true,
      url = "";
    get<Blob>(src, localStore)
      .then((b) => {
        if (!live) return;
        if (b instanceof Blob && b.size) url = URL.createObjectURL(b);
        setValue({ src, url });
      })
      .catch(() => {
        if (live) setValue({ src });
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, stored]);
  if (!stored) return { url: localUrl(src), loading: false };
  return value?.src === src
    ? { url: value.url, loading: false }
    : { url: undefined, loading: true };
}
export function useSrc(src = "") {
  return useMediaSource(src).url;
}
function restoreDraft(d: DB): Partial<DB> {
  return {
    draft: d.savedDraft?.draft ?? "",
    draftReply: d.savedDraft?.draftReply,
    draftEdit: undefined,
    savedDraft: undefined,
  };
}

// A target can disappear through the shared actions sheet while composing.
function checkComposer(db: DB) {
  let next = db;
  if (
    db.draftEdit &&
    !db.msgs.some((m) => m.id === db.draftEdit && m.own && m.type === "text")
  )
    next = { ...db, ...restoreDraft(db) };
  if (next.draftReply && !next.msgs.some((m) => m.id === next.draftReply))
    next = { ...next, draftReply: undefined };
  return next;
}

export function Provider({ children }: { children: React.ReactNode }) {
  const [db, setDB] = useState<DB>(initial),
    [loaded, load] = useState(false);
  const [views, nav] = useState<View[]>(() =>
    location.hash === "#chat" ? [{ name: "chat" }] : [],
  );
  const returning = useRef(false);
  const [activity, setActivity] = useState<string>();
  const storage = useRef(true);
  const [session, nextSession] = useState(0);
  const reply = db.draftReply ?? "",
    editing = db.draftEdit ?? "";
  const selectReply = (draftReply: string) => patch({ draftReply });
  const selectEdit = (draftEdit: string) =>
    patch((d) => {
      if (!draftEdit) return d.draftEdit ? restoreDraft(d) : {};
      return {
        draftEdit,
        savedDraft: d.savedDraft ?? {
          draft: d.draft,
          draftReply: d.draftReply,
        },
      };
    });
  const patch: Data["patch"] = (p) =>
    setDB((d) => {
      const delta = typeof p === "function" ? p(d) : p;
      const next = {
        ...d,
        ...delta,
        ...(delta.wall !== undefined && { wallChosen: true }),
      };
      return delta.msgs || delta.draftReply || delta.draftEdit
        ? checkComposer(next)
        : next;
    });
  const edit: Data["edit"] = (key, p) =>
    patch((d) => ({
      msgs: d.msgs.map((m) => (m.id === key ? { ...m, ...p } : m)),
    }));
  const focusTimer = useRef(0);
  const focus = () => {
    window.clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(
      () => document.getElementById("message")?.focus({ preventScroll: true }),
      70,
    );
  };
  useEffect(() => {
    get<DB>("duet-v1", localStore)
      .then((saved) => {
        if (saved)
          setDB(
            checkComposer(
              reconcile(
                {
                  ...initial(),
                  ...saved,
                  // Older builds always saved Plain, including for untouched settings.
                  wall:
                    !saved.wallChosen && (!saved.wall || saved.wall === "Plain")
                      ? "Stars & flowers"
                      : saved.wall,
                },
                Date.now(),
              ),
            ),
          );
      })
      .catch(() => {
        // A failed read must never overwrite existing history or prune its files.
        storage.current = false;
        toast.error(
          "Storage unavailable. Changes will last for this session.",
          { id: "storage" },
        );
      })
      .finally(() => load(true));
    // A reload dismisses nested sheets. Unwind their old history entries so
    // Android Back still returns to Chats in a single gesture.
    const landing = location.hash === "#chat" ? 1 : 0;
    const savedLevel = history.state?.level;
    if (
      Number.isInteger(savedLevel) &&
      savedLevel > landing &&
      savedLevel < history.length
    ) {
      history.go(landing - savedLevel);
    } else if (landing === 1) {
      if (!history.state?.level) {
        // Keep the incoming URL stable across a simultaneous reload. Only
        // drop the chat fragment when Back actually reaches the inbox.
        history.replaceState({ level: 0 }, "");
        history.pushState({ level: 1 }, "", "#chat");
      } else history.replaceState({ level: 1 }, "");
    } else history.replaceState({ level: 0 }, "");
    const pop = () => {
      if (returning.current) {
        returning.current = false;
        history.replaceState({ level: 1 }, "", "#chat");
        return;
      }
      const level = history.state?.level ?? 0;
      if (level === 0 && location.hash === "#chat")
        history.replaceState(
          { level: 0 },
          "",
          location.pathname + location.search,
        );
      nav((v) =>
        level === 1 && location.hash === "#chat"
          ? [{ name: "chat" }]
          : v.slice(0, level),
      );
    };
    window.addEventListener("popstate", pop);
    return () => {
      window.clearTimeout(focusTimer.current);
      window.removeEventListener("popstate", pop);
    };
  }, []);
  useLayoutEffect(() => {
    if (!loaded || !storage.current) return;
    localStore("readwrite", (store) => {
      store.put(db, "duet-v1");
      // Begin committing before navigation can abort a pending write.
      // Auto-commit otherwise waits for the put success event to run.
      const done = promisifyRequest(store.transaction);
      store.transaction.commit?.();
      return done;
    }).catch(() =>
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
    window.clearTimeout(focusTimer.current);
    if (call && name === "call") {
      toast("Return to the active call using the call timer.");
      return;
    }
    if (["call", "listen", "record", "viewer"].includes(name))
      document.querySelectorAll("audio").forEach((el) => el.pause());
    const v = { name, value };
    if (!replace || !views.length)
      history.pushState(
        { level: views.length + 1 },
        "",
        name === "chat" ? "#chat" : undefined,
      );
    nav((old) => [...(replace ? old.slice(0, -1) : old), v]);
  };
  function back() {
    if (views.length) history.back();
  }
  function home() {
    // Feature actions (reply, send, jump) always return to the conversation.
    if (!views.length) {
      go("chat");
      return;
    }
    if (views.length > 1) {
      returning.current = true;
      history.go(1 - views.length);
    } else history.replaceState({ level: 1 }, "", "#chat");
    nav([{ name: "chat" }]);
  }
  function jump(key: string) {
    home();
    // Chat stays mounted. Let it page in off-screen targets before measuring.
    document
      .querySelector(".timeline")
      ?.dispatchEvent(new CustomEvent("duet-jump", { detail: key }));
  }
  function send(p: Payload) {
    const m: Msg = {
      id: id(),
      type: "text",
      own: true,
      text: "",
      at: Date.now(),
      ...p,
    };
    if (m.scheduled != null) {
      if (!Number.isFinite(m.scheduled) || m.scheduled <= m.at) {
        toast("Choose a future time");
        return;
      }
      patch((d) => ({
        schedule: [...d.schedule, m],
        ...(d.draftEdit ? { draftEdit: undefined, savedDraft: undefined } : {}),
      }));
      toast("Scheduled on this device");
      return;
    }
    patch((d) => ({
      msgs: [...d.msgs, { ...m, status: d.offline ? "queued" : "sent" }],
      pendingReply:
        d.autorespond && !d.offline
          ? (pendingFor(m, m.at) ?? d.pendingReply)
          : d.pendingReply,
    }));
  }

  const { msgs, offline, schedule, pendingReply, autorespond } = db;
  useEffect(() => {
    if (!loaded) return;
    let timer: number;
    function arm() {
      window.clearTimeout(timer);
      const now = Date.now();
      const event = nextEvent(
        { msgs, offline, schedule, pendingReply, autorespond },
        now,
      );
      setActivity(event.activity);
      if (event.at === Infinity) return;
      if (event.at <= now) {
        setDB((current) => reconcile(current, now));
        return;
      }
      // Distant schedules exceed the signed 32-bit browser timeout.
      timer = window.setTimeout(arm, Math.min(event.at - now, 2_147_483_647));
    }
    arm();
    document.addEventListener("visibilitychange", arm);
    window.addEventListener("pageshow", arm);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
      window.removeEventListener("pageshow", arm);
    };
  }, [loaded, msgs, offline, schedule, pendingReply, autorespond]);
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    const last = msgs.at(-1);
    if (
      previous.current &&
      last?.id !== previous.current &&
      last?.id.startsWith("response-") &&
      db.notifications &&
      document.querySelector(".chat[inert]")
    ) {
      toast(db.name, { description: summary(last) });
    }
    previous.current = last?.id;
  }, [msgs, db.notifications, db.name]);
  const reset = () => {
    window.clearTimeout(focusTimer.current);
    toast.dismiss();
    setActivity(undefined);
    clear(localStore)
      .then(() => {
        toast("Sample conversation restored");
      })
      .catch(() =>
        toast.error(
          "Could not clear browser storage. Reset applies to this session only.",
        ),
      );
    nextSession((n) => n + 1);
    setDB(initial());
    home();
  };
  useEffect(() => {
    if (!loaded || !storage.current) return;
    // Clean up discarded local files between visits.
    const keep = new Set([
      db.avatar,
      ...db.msgs.map((m) => m.src),
      ...db.stickers,
      ...db.schedule.map((m) => m.src),
    ]);
    keys(localStore)
      .then((list) =>
        list.forEach((k) => {
          if (typeof k === "string" && k.startsWith("blob-") && !keep.has(k))
            void del(k, localStore).catch(() => {});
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
      key={session}
      value={{
        db,
        patch,
        edit,
        send,
        call,
        root: views[0]?.name ?? "inbox",
        view: views.at(-1) ?? { name: "inbox" },
        go,
        back,
        home,
        jump,
        reply,
        selectReply,
        editing,
        selectEdit,
        typing: activity === "Typing…",
        recording: activity === "Recording…",
        reset,
        focus,
      }}
    >
      {children}
    </Context.Provider>
  );
}
