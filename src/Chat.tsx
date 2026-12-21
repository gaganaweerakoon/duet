import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { toast } from "sonner";
import {
  Video,
  Phone,
  EllipsisVertical,
  Heart,
  Camera,
  Plus,
  Mic,
  Send,
  CheckCheck,
  Clock,
  Check,
  Pin,
  Reply,
  X,
  ArrowDown,
  FileText,
  ArrowUpRight,
  Headphones,
  Play,
  CircleDot,
  WifiOff,
  Radio,
  Ellipsis,
} from "lucide-react";
import { IconButton, Face, Wave } from "./common";
import { Textarea } from "./components/ui/textarea";
import { cn } from "./lib/utils";
import {
  useDuet,
  useSrc,
  day,
  summary,
  time,
  type Msg,
  picture,
} from "./model";

// Android can deliver a synthetic click to a sheet opened under a held finger.
// Cancel that gesture's release before it activates a sheet action.
function consumeRelease() {
  const cleanup = new AbortController();
  const options = { capture: true, passive: false, signal: cleanup.signal };
  document.addEventListener(
    "touchend",
    (e) => {
      if (e.cancelable) e.preventDefault();
      cleanup.abort();
    },
    options,
  );
  for (const name of ["touchcancel", "touchstart"])
    document.addEventListener(name, () => cleanup.abort(), options);
}
function Meta({ m }: { m: Msg }) {
  const I = {
    sent: Check,
    queued: Clock,
    delivered: CheckCheck,
    read: CheckCheck,
  }[m.status ?? "read"];
  return (
    <span className="meta">
      {m.edited ? "Edited  " : ""}
      {time(m.at)}
      {m.own && (
        <I
          size={16}
          aria-label={m.status}
          className={m.status === "read" ? "text-primary" : ""}
        />
      )}
    </span>
  );
}
export function LinkCard({ url }: { url: string }) {
  const [ready, show] = useState(url.startsWith("https://unsplash.com"));
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  return (
    <div className="mt-2 overflow-hidden bg-card/65 rounded-[11px]">
      {ready ? (
        <a
          href={u.href}
          target="_blank"
          rel="noreferrer noopener"
          className="block"
        >
          {u.hostname === "unsplash.com" && (
            <img
              alt=""
              src={picture("forest")}
              className="w-full h-28 object-cover"
            />
          )}
          <span className="p-2 flex gap-2 items-center font-semibold text-sm">
            {u.hostname === "unsplash.com"
              ? "Unsplash · Beautiful free images"
              : u.hostname}
            <ArrowUpRight size={16} />
          </span>
        </a>
      ) : (
        <button
          onClick={() => show(true)}
          className="p-2 text-sm font-medium text-primary"
        >
          Preview {u.hostname}
        </button>
      )}
    </div>
  );
}
function Bubble({ m }: { m: Msg }) {
  const { db, go, edit, jump, selectReply, selectEdit, focus } = useDuet();
  const reply = db.msgs.find((z) => z.id === m.reply);
  const src = useSrc(m.src),
    url = m.text.match(/https?:\/\/[^\s]+/i)?.[0];
  const press = useRef({ x: 0, y: 0, timeout: 0, block: false }),
    [swipe, setSwipe] = useState(0);
  const open = () => go("actions", m.id);
  function down(e: PointerEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("input")) return;
    clearTimeout(press.current.timeout);
    press.current = {
      block: false,
      x: e.clientX,
      y: e.clientY,
      timeout: window.setTimeout(() => {
        press.current.block = true;
        if (e.pointerType === "touch") consumeRelease();
        open();
      }, 490),
    };
  }
  function move(e: PointerEvent) {
    if (!e.buttons) return;
    const { x, y, timeout } = press.current;
    const dx = e.clientX - x,
      dy = e.clientY - y;
    if (Math.abs(dx) + Math.abs(dy) > 9) clearTimeout(timeout);
    if (Math.abs(dy) < 28 && Math.abs(dx) > 12 && e.pointerType !== "mouse") {
      press.current.block = true;
      setSwipe(Math.max(-66, Math.min(66, dx)));
    }
  }
  function up(cancel = false) {
    clearTimeout(press.current.timeout);
    if (!cancel && Math.abs(swipe) > 45) {
      selectEdit("");
      selectReply(m.id);
      focus();
    }
    setSwipe(0);
  }
  const multimedia = ["photo", "video", "round", "art", "sticker"].includes(
    m.type,
  );
  return (
    <div
      id={m.id}
      className={cn(
        "message flex relative group items-center",
        m.own ? "justify-end" : "justify-start",
        m.reaction && "pb-[17px]",
      )}
    >
      {swipe !== 0 && <Reply className="absolute text-primary" size={20} />}
      <div
        tabIndex={0}
        className={cn(
          "bubble",
          m.own ? "own" : "theirs",
          multimedia && !m.once && "media",
          m.type === "sticker" && "sticker",
          m.type === "round" && "round",
          m.type === "audio" && "voice",
        )}
        style={{ transform: swipe ? "translateX(" + swipe + "px)" : undefined }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => up()}
        onPointerCancel={() => up(true)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") up(true);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          clearTimeout(press.current.timeout);
          if (!press.current.block) {
            press.current.block = true;
            consumeRelease();
            open();
          }
        }}
        onClickCapture={(e) => {
          if (press.current.block) {
            e.stopPropagation();
            e.preventDefault();
            press.current.block = false;
          }
        }}
        onClick={(e) => {
          if (!(e.target as Element).closest("button,a,input")) open();
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && e.key === "Enter") open();
        }}
      >
        {m.reply && (
          <button onClick={() => jump(m.reply!)} className="quote">
            <strong>{reply?.own ? "You" : db.name}</strong>
            <span>{summary(reply)}</span>
          </button>
        )}
        {m.once ? (
          <button
            className="flex items-center gap-2 font-medium py-1"
            disabled={m.opened}
            onClick={() => {
              if (!m.opened) {
                edit(m.id, { opened: true, src: undefined });
                go("viewer", m);
              }
            }}
          >
            <CircleDot size={21} /> {m.opened ? "Opened" : "View once"}
          </button>
        ) : multimedia ? (
          m.type === "sticker" && !src ? (
            <span className="emoji">{m.text}</span>
          ) : (
            <button
              className="media-tile"
              aria-label={"Open " + summary(m)}
              onClick={() => go("viewer", m)}
            >
              {["video", "round"].includes(m.type) ? (
                <>
                  <video muted playsInline src={src} />
                  <Play fill="white" className="play-overlay" />
                </>
              ) : (
                <img
                  draggable="false"
                  src={src}
                  alt={m.text || "Shared image"}
                />
              )}
            </button>
          )
        ) : m.type === "audio" ? (
          <Wave src={src || ""} duration={m.duration} />
        ) : m.type === "file" ? (
          <a download={m.name} href={src} className="flex gap-2 py-1">
            <FileText className="shrink-0 text-primary" />
            {m.name}
          </a>
        ) : m.type === "call" || m.type === "song" ? (
          <button
            className="flex gap-2 py-1 items-center"
            onClick={() =>
              go(
                m.type === "call" ? "call" : "listen",
                m.type === "call"
                  ? { video: m.text.includes("Video") }
                  : m.text,
              )
            }
          >
            {m.type === "song" ? <Headphones /> : <Phone size={18} />}
            {m.text}
          </button>
        ) : null}
        {m.text && !["call", "song", "sticker"].includes(m.type) && !m.once && (
          <div className="body-text">
            {m.text}
            {url && <LinkCard url={url} />}
          </div>
        )}
        <Meta m={m} />
        {m.reaction && (
          <button
            className="reaction"
            title="Remove reaction"
            onClick={() => edit(m.id, { reaction: undefined })}
          >
            {m.reaction}
          </button>
        )}
      </div>
      <button
        className={cn("action-peek", m.own && "order-first")}
        onClick={open}
        aria-label={"Message options for " + summary(m)}
      >
        <Ellipsis size={18} />
      </button>
    </div>
  );
}
export function Chat({ mini }: { mini: boolean }) {
  const {
    db,
    patch,
    go,
    send,
    edit,
    jump,
    reply,
    selectReply,
    editing,
    selectEdit,
    view,
    typing,
    recording,
  } = useDuet();
  const area = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    [far, setFar] = useState(false);
  const [round, mode] = useState(false),
    timer = useRef(0),
    held = useRef(false);
  const quote = db.msgs.find((m) => m.id === (editing || reply)),
    pin = db.msgs.find((m) => m.id === db.pinned);
  const submit = () => {
    const text = db.draft.trim();
    if (!text) return;
    if (editing) edit(editing, { text, edited: true });
    else send({ text, reply: reply || undefined });
    patch({ draft: "" });
    selectEdit("");
    selectReply("");
    input.current?.focus();
  };
  const last = db.msgs.at(-1);
  const days = new Map<string, Msg[]>();
  for (const msg of db.msgs) {
    const label = day(msg.at);
    if (!days.has(label)) days.set(label, []);
    days.get(label)!.push(msg);
  }
  const bottom = () => {
    if (area.current) area.current.scrollTop = area.current.scrollHeight;
  };
  useLayoutEffect(() => {
    if (quote || last?.own || !far) bottom();
  }, [last?.id, quote?.id, db.pinned]);
  useLayoutEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = "24px";
      el.style.height = Math.min(116, el.scrollHeight) + "px";
    }
    if (!far) bottom();
  }, [db.draft]);
  useEffect(() => {
    const el = area.current!;
    const ob = new ResizeObserver(() => {
      if (!far) bottom();
    });
    ob.observe(el);
    ob.observe(el.firstElementChild!);
    return () => ob.disconnect();
  }, [far]);
  const sendOrRecord = () => {
    if (held.current) {
      held.current = false;
      return;
    }
    if (db.draft.trim()) submit();
    else {
      mode(!round);
      toast(
        round ? "Voice mode · Hold to record" : "Video mode · Hold to record",
        {
          id: "mode",
          action: { label: "Record", onClick: () => go("record", !round) },
        },
      );
    }
  };
  const openLong = () => {
    if (db.draft.trim()) {
      if (!editing) go("schedule");
    } else go("record", round);
  };
  return (
    <main
      className="chat"
      aria-hidden={view.name !== "chat" && !mini}
      inert={view.name !== "chat" && !mini}
    >
      <header className="bar chatbar">
        <button
          aria-label="Open profile and shared media"
          className="flex items-center min-w-0 gap-3 text-left grow"
          onClick={() => go("profile")}
        >
          <span className="relative">
            <Face />
            {!db.offline && (
              <i className="absolute bottom-0 right-0 rounded-full size-[13px] bg-[#28AB6D] border-[2px] border-card" />
            )}
          </span>
          <span className="min-w-0">
            <b className="block truncate font-semibold text-[19px] tracking-tight">
              {db.name}
            </b>
            <span
              className="text-primary text-[13px] font-medium block"
              aria-live="polite"
            >
              {db.offline
                ? "Offline"
                : recording
                  ? "Recording…"
                  : typing
                    ? "Typing…"
                    : "Online"}{" "}
              · Demo
            </span>
          </span>
        </button>
        <IconButton
          icon={Video}
          label="Video call"
          onClick={() => go("call", { video: true })}
        />
        <IconButton
          icon={Phone}
          label="Voice call"
          onClick={() => go("call", { video: false })}
        />
        <IconButton
          icon={EllipsisVertical}
          label="Menu"
          onClick={() => go("menu")}
        />
      </header>
      {pin && (
        <div className="flex bg-card border-t items-center px-3">
          <button
            className="flex min-w-0 flex-1 gap-2 text-sm text-primary items-center py-2.5"
            onClick={() => jump(pin.id)}
          >
            <Pin size={16} />
            <span className="truncate">{summary(pin)}</span>
          </button>
          <IconButton
            label="Unpin"
            className="size-10"
            icon={X}
            onClick={() => patch({ pinned: "" })}
          />
        </div>
      )}
      {db.offline && (
        <button
          className="flex gap-2 items-center justify-center text-sm bg-accent py-2"
          onClick={() => patch({ offline: false })}
        >
          <WifiOff size={16} />
          Offline demo · Tap to reconnect
        </button>
      )}
      <div
        className={cn("thread", db.wall !== "Plain" && "with-wall")}
        style={
          db.wall !== "Plain"
            ? { backgroundImage: "url(" + picture(db.wall) + ")" }
            : {}
        }
      >
        <div
          ref={area}
          className="timeline"
          onScroll={(e) => {
            const el = e.currentTarget;
            setFar(el.scrollHeight - el.clientHeight - el.scrollTop > 125);
          }}
        >
          <div className="messages">
            {Array.from(days, ([label, items]) => (
              <div key={label} className="message-day">
                <div className="date">
                  <span>{label}</span>
                </div>
                {items.map((m) => (
                  <Bubble m={m} key={m.id} />
                ))}
              </div>
            ))}
            {!last && (
              <div className="py-16 text-center text-muted-foreground">
                Your conversation starts here.
              </div>
            )}
          </div>
        </div>
        <div className="composer-wrap">
          {far && (
            <IconButton
              label="Latest message"
              icon={ArrowDown}
              onClick={bottom}
              className="absolute right-4 -top-14 bg-card shadow-md"
            />
          )}
          {quote && (
            <div className="flex items-center p-2 bg-card mb-2 rounded-2xl">
              <span className="quote flex-1 min-w-0">
                <strong>
                  {editing
                    ? "Edit message"
                    : "Reply to " + (quote.own ? "yourself" : db.name)}
                </strong>
                <span>{summary(quote)}</span>
              </span>
              <IconButton
                label="Cancel"
                icon={X}
                onClick={() => {
                  if (editing) patch({ draft: "" });
                  selectReply("");
                  selectEdit("");
                }}
              />
            </div>
          )}
          <div className="composer">
            <div className="field">
              <IconButton
                label="Attach"
                icon={Plus}
                onClick={() => go("attach")}
              />
              <Textarea
                ref={input}
                id="message"
                aria-label="Message"
                placeholder="Message"
                value={db.draft}
                onChange={(e) => patch({ draft: e.target.value })}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    matchMedia("(pointer:fine)").matches
                  ) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                maxLength={4000}
              />
              <IconButton label="Us" icon={Heart} onClick={() => go("us")} />
              {!db.draft.trim() && (
                <IconButton
                  label="Camera"
                  icon={Camera}
                  onClick={() => go("camera")}
                />
              )}
            </div>
            <IconButton
              className="send"
              label={
                db.draft.trim()
                  ? editing
                    ? "Save edit"
                    : "Send"
                  : round
                    ? "Video message"
                    : "Voice message"
              }
              icon={
                db.draft.trim() ? (editing ? Check : Send) : round ? Radio : Mic
              }
              onPointerDown={(e) => {
                held.current = false;
                if (e.pointerType === "mouse") e.preventDefault();
                timer.current = window.setTimeout(() => {
                  held.current = true;
                  if (e.pointerType === "touch") consumeRelease();
                  openLong();
                }, 410);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                clearTimeout(timer.current);
                if (!held.current) {
                  held.current = true;
                  consumeRelease();
                  openLong();
                }
              }}
              onPointerCancel={() => clearTimeout(timer.current)}
              onPointerUp={() => clearTimeout(timer.current)}
              onPointerLeave={() => clearTimeout(timer.current)}
              onClick={sendOrRecord}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
