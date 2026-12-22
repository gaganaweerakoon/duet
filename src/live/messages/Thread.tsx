import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { time, useDuet } from "../../model";
import { wallpaperStyle } from "../../ui/wallpaper";
import type { Conversation } from "./session";
import type { Row } from "./protocol";

function links(text: string) {
  return text.split(/(\bhttps?:\/\/[^\s<>"]+)/gi).map((part, i) => {
    if (!(i % 2)) return part;
    try {
      const url = new URL(part);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        /[\\\u202a-\u202e\u2066-\u2069]/u.test(part)
      )
        return part;
      return (
        <a
          className="underline"
          key={i}
          href={url.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
        >
          {part}
        </a>
      );
    } catch {
      return part;
    }
  });
}
export function status(row: Row) {
  if (row.archived) return "Delivered previously";
  if (row.status === "read") return "Delivered · Read";
  if (row.status === "delivered") return "Delivered";
  if (row.status === "sent") return "Sent";
  if (row.status === "failed") return "Failed · delivery uncertain";
  if (row.status === "sending") return "Sending";
  return "Queued";
}
export const summary = (row?: Row) =>
  row?.deleted ? "Message removed" : (row?.text ?? "Message unavailable");
export function Thread({
  chat,
  select,
  jump,
  blocked,
}: {
  chat: Conversation;
  select: (row: Row) => void;
  jump?: { id: string };
  blocked: boolean;
}) {
  const { db } = useDuet();
  const area = useRef<HTMLDivElement>(null);
  const { rows, pin } = chat.thread;
  const index = new Map(rows.map((row) => [row.id, row]));
  const pinned = pin?.target ? index.get(pin.target) : undefined;
  const [highlight, flash] = useState("");
  const follow = useRef(true);
  const [away, setAway] = useState(false);
  const timeout = useRef(0);
  function latest() {
    const el = area.current!;
    el.scrollTop = el.scrollHeight;
    follow.current = true;
    setAway(false);
  }
  function go(id: string) {
    const row = area.current?.querySelector<HTMLElement>(
      '[data-row="' + id + '"]',
    );
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.focus({ preventScroll: true });
    flash(id);
    clearTimeout(timeout.current);
    timeout.current = window.setTimeout(() => flash(""), 1600);
  }
  useLayoutEffect(() => {
    if (jump) go(jump.id);
  }, [jump]);
  useEffect(() => () => clearTimeout(timeout.current), []);
  useLayoutEffect(() => {
    if (follow.current) latest();
    const observer = new ResizeObserver(() => {
      if (follow.current) latest();
    });
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, [rows.length]);
  // Intersection alone still fires behind a modal or in an unfocused tab.
  useEffect(() => {
    const el = area.current!;
    if (blocked || chat.mode !== "ready") return;
    const unread = new Map(
      rows
        .filter(
          (row) => !row.own && !row.basic && !row.deleted && !row.readSent,
        )
        .map((row) => [row.id, row]),
    );
    if (!unread.size) return;
    const elements = new Map<string, HTMLElement>();
    for (const node of el.querySelectorAll<HTMLElement>("[data-row]")) {
      const id = node.dataset.row;
      const body = node.querySelector<HTMLElement>(".body-text");
      if (id && body && unread.has(id)) elements.set(id, body);
    }
    let frame = 0,
      timer = 0;
    function check() {
      if (
        document.visibilityState !== "visible" ||
        !document.hasFocus() ||
        document.querySelector('[role="dialog"]')
      )
        return;
      const box = el.getBoundingClientRect();
      for (const [id, row] of unread) {
        const item = elements.get(id);
        if (!item) continue;
        const rect = item.getBoundingClientRect();
        const top = Math.max(rect.top, box.top, 0);
        const bottom = Math.min(rect.bottom, box.bottom, window.innerHeight);
        if (!rect.height || bottom - top < Math.min(48, rect.height * 0.6))
          continue;
        const hit = document.elementFromPoint(
          (rect.left + rect.right) / 2,
          (top + bottom) / 2,
        );
        if (hit && item.contains(hit)) {
          if (chat.markRead(row)) unread.delete(id);
          else {
            clearTimeout(timer);
            timer = window.setTimeout(schedule, 1000);
          }
        }
      }
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(check);
    }
    const observer = new IntersectionObserver(schedule, {
      root: el,
      threshold: [0, 0.6, 1],
    });
    elements.forEach((item) => observer.observe(item));
    const events = new AbortController(),
      options = { signal: events.signal };
    window.addEventListener("focus", schedule, options);
    window.addEventListener("resize", schedule, options);
    document.addEventListener("visibilitychange", schedule, options);
    el.addEventListener("scroll", schedule, options);
    const modal = new MutationObserver(schedule);
    modal.observe(document.body, { childList: true });
    schedule();
    return () => {
      events.abort();
      observer.disconnect();
      modal.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [chat, chat.mode, rows.length, blocked]);

  return (
    <>
      {pinned && !pinned.deleted && (
        <button
          className="px-4 min-h-10 truncate bg-card text-primary"
          aria-label="Jump to pinned message"
          onClick={() => go(pinned.id)}
        >
          Pinned · {pinned.text}
        </button>
      )}
      <div
        ref={area}
        className="scroll-pane px-3 gap-2 pt-3"
        style={wallpaperStyle(db.wall)}
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 35;
          setAway(!follow.current);
        }}
      >
        <p className="caption self-center rounded-xl bg-card px-3 py-1 text-center">
          {chat.keeping
            ? chat.history.error
              ? "History save failed"
              : chat.history.saving
                ? "Saving locally…"
                : "Local history enabled"
            : "Direct session · Leaving clears this chat"}
        </p>
        {rows.map((m) => {
          const quote = m.reply ? index.get(m.reply) : undefined;
          return (
            <div
              key={m.id}
              data-row={m.id}
              tabIndex={0}
              className={
                "bubble " +
                (m.own ? "own self-end" : "theirs self-start") +
                (highlight === m.id ? " ring-2 ring-primary" : "")
              }
              onClick={() => select(m)}
              onKeyDown={(e) => {
                if (
                  e.target === e.currentTarget &&
                  ["Enter", " "].includes(e.key)
                ) {
                  e.preventDefault();
                  select(m);
                }
              }}
            >
              {m.reply && (
                <button
                  className="quote w-full"
                  disabled={!quote}
                  onClick={(e) => {
                    e.stopPropagation();
                    go(m.reply!);
                  }}
                >
                  <strong>
                    {quote ? (quote.own ? "You" : "Partner") : "Reply"}
                  </strong>
                  <span>{summary(quote)}</span>
                </button>
              )}
              <div className="body-text">
                {m.deleted ? <em>Message removed</em> : links(m.text)}
              </div>
              {(m.myReaction?.emoji || m.theirReaction?.emoji) && (
                <span className="flex gap-1">
                  {m.myReaction?.emoji && (
                    <span aria-label="Your reaction">{m.myReaction.emoji}</span>
                  )}
                  {m.theirReaction?.emoji && (
                    <span aria-label="Partner reaction">
                      {m.theirReaction.emoji}
                    </span>
                  )}
                </span>
              )}
              <span className="meta flex-wrap">
                {m.edited && "Edited · "}
                {time(m.at)} {m.own && status(m)}
                {!m.deleted && (
                  <button
                    aria-label="Live message actions"
                    className="px-2 py-1 font-bold"
                  >
                    •••
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {away && (
        <button className="text-primary bg-card py-2" onClick={latest}>
          Latest messages ↓
        </button>
      )}
    </>
  );
}
