import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { day, type Msg } from "../model";

const PAGE = 60;
const WINDOW = PAGE * 3;

function anchor(el: HTMLDivElement) {
  const top = el.getBoundingClientRect().top;
  const rows = el.querySelectorAll<HTMLElement>(".message");
  let low = 0,
    high = rows.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (rows[mid].getBoundingClientRect().bottom < top) low = mid + 1;
    else high = mid;
  }
  const row = rows[low];
  return row && { id: row.id, offset: row.getBoundingClientRect().top - top };
}

function useToday() {
  const [today, setToday] = useState(() => new Date().toDateString());
  useEffect(() => {
    let timer: number;
    function refresh() {
      const now = new Date();
      setToday(now.toDateString());
      window.clearTimeout(timer);
      timer = window.setTimeout(
        refresh,
        now.setHours(24, 0, 0, 0) - Date.now() + 1,
      );
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return today;
}

export function useTimeline(msgs: Msg[], schedule: Msg[]) {
  const area = useRef<HTMLDivElement>(null);
  const [first, setFirst] = useState<number | null>(null);
  const [far, setFar] = useState(false);
  const [unreadIds, setUnread] = useState<string[]>([]);
  const unread = useMemo(() => {
    if (!unreadIds.length) return [];
    const ids = new Set(msgs.map((m) => m.id));
    return unreadIds.filter((id) => ids.has(id));
  }, [msgs, unreadIds]);
  const [target, seek] = useState("");
  const following = useRef(true);
  const mark = useRef<ReturnType<typeof anchor>>(undefined);
  const previous = useRef({ msgs, schedule });
  const max = Math.max(0, msgs.length - WINDOW);
  const start = Math.min(first ?? max, max);
  const newer = start < max;
  const today = useToday();
  const days = useMemo(() => {
    const groups = new Map<number, Msg[]>();
    for (const msg of msgs.slice(start, start + WINDOW)) {
      const key = new Date(msg.at).setHours(0, 0, 0, 0);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(msg);
    }
    return Array.from(groups, ([key, items]) => ({
      key,
      items,
      label: day(key),
    }));
  }, [msgs, start, today]);

  function latest() {
    following.current = true;
    mark.current = undefined;
    setFar(false);
    setUnread((ids) => (ids.length ? [] : ids));
    setFirst(null);
    const el = area.current!;
    el.scrollTop = el.scrollHeight;
  }
  function track() {
    const el = area.current!;
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    following.current = !newer && remaining < 40;
    setFar(!following.current);
    if (following.current) {
      setFirst(null);
      setUnread((ids) => (ids.length ? [] : ids));
      mark.current = undefined;
    } else {
      mark.current = anchor(el);
    }
    if (start && el.scrollTop < 64) setFirst(Math.max(0, start - PAGE));
    else if (newer && remaining < 64) setFirst(Math.min(max, start + PAGE));
  }
  function restore() {
    const el = area.current!;
    if (following.current) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    const saved = mark.current;
    const row = saved && document.getElementById(saved.id);
    if (saved && row) {
      el.scrollTop +=
        row.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        saved.offset;
    }
  }
  useLayoutEffect(() => {
    const el = area.current!;
    const observer = new ResizeObserver(restore);
    observer.observe(el);
    observer.observe(el.firstElementChild!);
    function jump(event: Event) {
      seek((event as CustomEvent<string>).detail);
    }
    el.addEventListener("duet-jump", jump);
    return () => {
      observer.disconnect();
      el.removeEventListener("duet-jump", jump);
    };
  }, []);

  useLayoutEffect(() => {
    const last = previous.current.msgs.at(-1);
    const scheduled = previous.current.schedule;
    previous.current = { msgs, schedule };
    if (last && last.id !== msgs.at(-1)?.id) {
      const at = msgs.findLastIndex((m) => m.id === last.id);
      if (at !== -1) {
        const added = msgs.slice(at + 1);
        // Only a deliberate send should take the reader away from history.
        if (
          added.some(
            (m) => m.own && !scheduled.some((item) => item.id === m.id),
          )
        )
          latest();
        else if (!following.current)
          setUnread((ids) => [...ids, ...added.map((m) => m.id)]);
      }
    }
    restore();
  }, [msgs, schedule, start, today]);

  const flashTimer = useRef(0);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  useLayoutEffect(() => {
    if (!target) return;
    const index = msgs.findIndex((m) => m.id === target);
    if (index < 0) {
      toast("Message no longer available");
    } else if (index < start || index >= start + WINDOW) {
      setFirst(Math.max(0, index - PAGE));
      return;
    } else {
      const el = area.current!;
      const row = document.getElementById(target)!;
      el.scrollTop +=
        row.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        Math.max(0, (el.clientHeight - row.offsetHeight) / 2);
      track();
      el.querySelector(".flash")?.classList.remove("flash");
      row.classList.add("flash");
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(
        () => row.classList.remove("flash"),
        1700,
      );
    }
    seek("");
  }, [target, start, msgs]);
  return {
    area,
    days,
    far,
    unread: unread.length,
    firstUnread: () => seek(unread[0]),
    latest,
    track,
  };
}
