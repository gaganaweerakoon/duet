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
  ArrowLeft,
  Sticker,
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
  WifiOff,
  Radio,
  Ellipsis,
} from "lucide-react";
import { IconButton, Face } from "./common";
import { Textarea } from "./components/ui/textarea";
import { cn } from "./lib/utils";
import { useDuet, summary, time, type Msg } from "./model";

import { wallpaperStyle } from "./ui/wallpaper";
import { command, Suggestions, useGestures } from "./ui/Gestures";
import "./messaging/thread.css";
import { Content, LinkCard } from "./messaging/Content";
import { useTimeline } from "./messaging/useTimeline";
import { usePress } from "./messaging/usePress";

export { LinkCard };

function Meta({ m }: { m: Msg }) {
  const Receipt = {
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
        <Receipt
          size={16}
          aria-label={m.status}
          className={m.status === "read" ? "text-primary" : ""}
        />
      )}
    </span>
  );
}
function group(a?: Msg, b?: Msg) {
  return (
    !!a &&
    !!b &&
    a.own === b.own &&
    b.at >= a.at &&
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
  const url = m.text
    ?.match(/\bhttps?:\/\/[^\s<>"]+/i)?.[0]
    .replace(/[.,!?;:]+$/, "");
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
        m.reaction && "pb-[23px]",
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
          !m.once && m.type === "sticker" && "sticker",
          !m.once && m.type === "round" && "round",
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
        <Content m={m} model={model} key={m.src} />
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
            aria-label={"Remove reaction " + m.reaction}
            onClick={() => {
              model.current.edit(m.id, { reaction: undefined });
              toast("Reaction removed", {
                id: "undo-reaction",
                action: {
                  label: "Undo",
                  onClick: () =>
                    model.current.patch((d) => ({
                      msgs: d.msgs.map((item) =>
                        item.id === m.id && !item.reaction
                          ? { ...item, reaction: m.reaction }
                          : item,
                      ),
                    })),
                },
              });
            }}
          >
            {m.reaction}
          </button>
        )}
      </div>
      <button
        className={cn(
          "action-peek",
          m.type !== "text" && "media-actions",
          m.own && "order-first",
        )}
        onClick={open}
        aria-label="Message options"
        aria-description={summary(m)}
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
  const { area, days, far, latest, track, unread, firstUnread } = useTimeline(
    db.msgs,
    db.schedule,
  );
  const [round, mode] = useState(false);
  const byId = useMemo(() => new Map(db.msgs.map((m) => [m.id, m])), [db.msgs]);
  const quote = byId.get(editing || reply),
    pin = byId.get(db.pinned);
  const { fire, effect } = useGestures(view.name === "chat");
  const lastSubmit = useRef(-Infinity);
  const cancel = () => (editing ? selectEdit("") : selectReply(""));
  const submit = () => {
    const text = db.draft.trim();
    if (!text) return;
    lastSubmit.current = performance.now();
    const gesture = command(text);
    if (gesture) {
      if (editing) {
        toast("Finish editing before sending a gesture");
        return;
      }
      fire(gesture);
      patch({ draft: "" });
      return;
    }
    if (editing) {
      edit(editing, { text, edited: true });
      selectEdit("");
    } else {
      send({ text, reply: reply || undefined });
      patch({ draft: "", draftReply: undefined });
    }
    input.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    const el = input.current!;
    el.style.height = "24px";
    el.style.height = Math.min(120, el.scrollHeight) + "px";
  }, [db.draft]);
  const sendOrRecord = () => {
    // The send button becomes a mic at the same coordinates after sending.
    if (performance.now() - lastSubmit.current < 350 && !db.draft.trim())
      return;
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
    if (editing || command(db.draft)) return;
    if (db.draft.trim()) go("schedule");
    else go("record", round);
  };
  const inactive = view.name !== "chat" && !mini;
  const { handlers } = usePress(openLong, {
    tap: sendOrRecord,
    disabled: inactive,
  });
  return (
    <main className="chat" aria-hidden={inactive} inert={inactive}>
      {effect}
      <header className="bar chatbar">
        <IconButton
          icon={ArrowLeft}
          label="Back to chats"
          onClick={data.back}
        />
        <button
          aria-label="Open profile and shared media"
          className="flex items-center min-w-0 gap-2 text-left grow"
          onClick={() => go("profile")}
        >
          <span className="relative">
            <Face className="size-9" />
            {!db.offline && (
              <i className="absolute bottom-0 right-0 rounded-full size-[11px] bg-[#28AB6D] border-[2px] border-card" />
            )}
          </span>
          <span className="min-w-0">
            <b className="block truncate font-semibold text-base tracking-tight">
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
        style={wallpaperStyle(db.wall)}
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
              {unread > 0 && (
                <button
                  onClick={firstUnread}
                  className="new-messages"
                  aria-live="polite"
                >
                  {unread} new {unread === 1 ? "message" : "messages"}
                </button>
              )}
              <IconButton
                label="Latest message"
                icon={ArrowDown}
                onClick={latest}
                className="bg-card shadow-md"
              />
            </div>
          )}
          {quote && (
            <div className="draft-context flex items-center p-2 bg-card mb-2 rounded-2xl">
              <span className="quote flex-1 min-w-0">
                <strong>
                  {editing
                    ? "Edit message"
                    : "Reply to " + (quote.own ? "yourself" : db.name)}
                </strong>
                <span>{summary(quote)}</span>
              </span>
              <IconButton label="Cancel" icon={X} onClick={cancel} />
            </div>
          )}
          {!editing && (
            <Suggestions
              text={db.draft}
              choose={(draft) => {
                patch({ draft });
                input.current?.focus();
              }}
            />
          )}
          <div className="composer">
            <div className="field">
              <IconButton
                label="Stickers"
                icon={Sticker}
                onClick={() => go("stickers")}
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
                    cancel();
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
              {!editing && (
                <IconButton
                  label="Attach"
                  icon={Plus}
                  onClick={() => go("attach")}
                />
              )}
              {db.draft.trim() && !editing && !command(db.draft) && (
                <IconButton
                  label="Schedule"
                  icon={ClockPlus}
                  onClick={() => go("schedule")}
                />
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
              disabled={!!editing && !db.draft.trim()}
              label={
                editing
                  ? "Save edit"
                  : db.draft.trim()
                    ? "Send"
                    : round
                      ? "Video message"
                      : "Voice message"
              }
              icon={
                editing ? Check : db.draft.trim() ? Send : round ? Radio : Mic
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
