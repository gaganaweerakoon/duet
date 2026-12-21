import {
  useLayoutEffect,
  useRef,
  useState,
  memo,
  useMemo,
  type RefObject,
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
  ClockPlus,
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
import { useDuet, useSrc, summary, time, type Msg, picture } from "./model";

import "./messaging/thread.css";
import { useTimeline } from "./messaging/useTimeline";
import { usePress } from "./messaging/usePress";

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
      <time
        dateTime={new Date(m.at).toISOString()}
        title={new Date(m.at).toLocaleString()}
      >
        {time(m.at)}
      </time>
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
function group(a?: Msg, b?: Msg) {
  return (
    !!a &&
    !!b &&
    a.own === b.own &&
    b.at - a.at < 300000 &&
    !a.reaction &&
    a.type !== "call" &&
    b.type !== "call"
  );
}
type Model = RefObject<ReturnType<typeof useDuet>>;
const Bubble = memo(function Bubble({
  m,
  reply,
  name,
  model,
  joined,
  follows,
}: {
  m: Msg;
  reply?: Msg;
  name: string;
  model: Model;
  joined: boolean;
  follows: boolean;
}) {
  const src = useSrc(m.src),
    url = m.text.match(/https?:\/\/[^\s]+/i)?.[0];
  const open = () => model.current.go("actions", m.id);
  const { handlers, offset: swipe } = usePress(open, {
    swipe: () => {
      const { selectEdit, selectReply, focus } = model.current;
      selectEdit("");
      selectReply(m.id);
      focus();
    },
  });
  const multimedia = ["photo", "video", "round", "art", "sticker"].includes(
    m.type,
  );
  return (
    <div
      id={m.id}
      className={cn(
        "message flex relative group items-center",
        joined && "joined",
        follows && "continues",
        m.own ? "justify-end" : "justify-start",
        m.reaction && "pb-[17px]",
      )}
    >
      {swipe !== 0 && (
        <Reply
          aria-hidden
          className={cn(
            "absolute text-primary",
            swipe > 0 ? "left-2" : "right-2",
          )}
          size={20}
        />
      )}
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
        {...handlers}
        onClick={(e) => {
          if (!(e.target as Element).closest("button,a,input")) open();
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && ["Enter", " "].includes(e.key)) {
            e.preventDefault();
            open();
          }
        }}
      >
        {m.reply && (
          <button
            disabled={!reply}
            onClick={() => model.current.jump(m.reply!)}
            className="quote"
          >
            {reply && <strong>{reply.own ? "You" : name}</strong>}
            <span>{summary(reply)}</span>
          </button>
        )}
        {m.once ? (
          <button
            className="flex items-center gap-2 font-medium py-1"
            disabled={m.opened}
            onClick={() => {
              if (!m.opened) {
                model.current.edit(m.id, { opened: true, src: undefined });
                model.current.go("viewer", m);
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
              onClick={() => model.current.go("viewer", m)}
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
              model.current.go(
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
            onClick={() => model.current.edit(m.id, { reaction: undefined })}
          >
            {m.reaction}
          </button>
        )}
      </div>
      <button
        className={cn(
          "action-peek",
          multimedia && "media-actions",
          m.own && "order-first",
        )}
        onClick={open}
        aria-label={"Message options for " + summary(m)}
      >
        <Ellipsis size={18} />
      </button>
    </div>
  );
});
export function Chat({ mini }: { mini: boolean }) {
  const data = useDuet();
  const model = useRef(data);
  useLayoutEffect(() => {
    model.current = data;
  });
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
  } = data;
  const input = useRef<HTMLTextAreaElement>(null);
  const { area, days, far, latest, track, unread } = useTimeline(db.msgs);
  const [round, mode] = useState(false);
  const byId = useMemo(() => new Map(db.msgs.map((m) => [m.id, m])), [db.msgs]);
  const quote = byId.get(editing || reply),
    pin = byId.get(db.pinned);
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
  useLayoutEffect(() => {
    const el = input.current!;
    el.style.height = "24px";
    el.style.height = Math.min(120, el.scrollHeight) + "px";
  }, [db.draft]);
  const sendOrRecord = () => {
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
  const inactive = view.name !== "chat" && !mini;
  const { handlers } = usePress(openLong, {
    tap: sendOrRecord,
    disabled: inactive,
  });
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
              className="presence text-primary text-[13px] font-medium block"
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
            aria-label={"Pinned message: " + summary(pin)}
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
          onScroll={track}
          role="region"
          aria-label="Conversation"
          tabIndex={0}
        >
          <div className="messages">
            {days.map(({ key, label, items }) => (
              <div key={key} className="message-day">
                <div className="date">
                  <span>{label}</span>
                </div>
                {items.map((m, i) => (
                  <Bubble
                    m={m}
                    key={m.id}
                    reply={byId.get(m.reply ?? "")}
                    name={db.name}
                    model={model}
                    joined={group(items[i - 1], m)}
                    follows={group(m, items[i + 1])}
                  />
                ))}
              </div>
            ))}
            {!db.msgs.length && (
              <div className="py-16 text-center text-muted-foreground">
                Your conversation starts here.
              </div>
            )}
          </div>
        </div>
        <div className="composer-wrap">
          {far && (
            <div className="absolute right-4 -top-14 flex items-center">
              <span role="status" className="sr-only">
                {unread > 0 ? unread + " new messages" : ""}
              </span>
              <IconButton
                label="Latest message"
                icon={ArrowDown}
                onClick={latest}
                className="bg-card shadow-md"
              />
              {unread > 0 && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-1 -top-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold min-w-5 h-5 px-1 text-center leading-5"
                >
                  {unread}
                </span>
              )}
            </div>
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
                  if (e.key === "Escape" && (editing || reply)) {
                    e.stopPropagation();
                    if (editing) patch({ draft: "" });
                    selectEdit("");
                    selectReply("");
                  }
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    (e.ctrlKey ||
                      e.metaKey ||
                      matchMedia("(pointer:fine)").matches)
                  ) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                maxLength={4000}
              />
              {db.draft.trim() && !editing ? (
                <IconButton
                  label="Schedule"
                  icon={ClockPlus}
                  onClick={() => go("schedule")}
                />
              ) : (
                <IconButton label="Us" icon={Heart} onClick={() => go("us")} />
              )}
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
              {...handlers}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.shiftKey) {
                  e.preventDefault();
                  openLong();
                }
              }}
              onClick={sendOrRecord}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
