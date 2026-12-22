import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ArrowLeft,
  Download,
  ZoomIn,
  ZoomOut,
  FileText,
  FolderOpen,
  Play,
  Music,
  Link,
  ImageOff,
  ChevronRight,
} from "lucide-react";
import { IconButton, Page } from "./common";
import {
  useDuet,
  summary,
  clock,
  useSrc,
  day,
  date,
  time,
  type Msg,
} from "./model";
import "./media-calls/media.css";
export { Attach } from "./media-calls/Attach";
export { Preview } from "./media-calls/Preview";
export { Record } from "./media-calls/Record";

const movie = (m: Msg) => m.type === "round" || m.type === "video";
const groups: Record<string, string[]> = {
  Photos: ["photo", "art", "sticker"],
  Videos: ["video", "round"],
  Files: ["file"],
  Audio: ["audio", "song"],
  Links: [],
};
const visual = (m: Msg) =>
  !m.once && !!m.src && (groups.Photos.includes(m.type) || movie(m));

function Thumb({ m }: { m: Msg }) {
  const src = useSrc(m.src);
  const [broken, fail] = useState(false);
  if (broken || !m.src)
    return (
      <span className="grid place-items-center aspect-square">
        <ImageOff aria-label="Unavailable" />
      </span>
    );
  return movie(m) ? (
    <>
      <video
        muted
        playsInline
        className="object-cover aspect-square size-full"
        preload="metadata"
        src={src}
        onError={() => fail(true)}
      />
      <span className="absolute bottom-1 left-1 rounded-full px-1.5 py-1 bg-black/70 text-white flex items-center gap-1 text-xs">
        <Play size={12} fill="white" />
        {m.duration ? clock(m.duration) : null}
      </span>
    </>
  ) : (
    <img
      className="object-cover aspect-square size-full"
      alt={summary(m)}
      src={src}
      loading="lazy"
      onError={() => fail(true)}
    />
  );
}

export function Viewer() {
  const { view, db, back, jump } = useDuet();
  const initial = view.value as Msg;
  const [media] = useState(() =>
    initial.once || !visual(initial) ? [initial] : db.msgs.filter(visual),
  );
  const [pos, select] = useState(() =>
    Math.max(
      0,
      media.findIndex((m) => m.id === initial.id),
    ),
  );
  const msg = media[pos] ?? initial;
  const url = useSrc(msg.src);
  const [zoom, setZoom] = useState(false);
  const [broken, fail] = useState(false);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const choose = (i: number) => {
    if (i < 0 || i >= media.length || i === pos) return;
    fail(false);
    setZoom(false);
    select(i);
  };
  useLayoutEffect(() => {
    const el = stage.current;
    if (el) {
      el.scrollLeft = zoom ? (el.scrollWidth - el.clientWidth) / 2 : 0;
      el.scrollTop = zoom ? (el.scrollHeight - el.clientHeight) / 2 : 0;
    }
    strip.current
      ?.querySelector("[aria-current=true]")
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pos, zoom]);
  useEffect(() => {
    if (url) return;
    const id = setTimeout(() => fail(true), 5000);
    return () => clearTimeout(id);
  }, [url, msg.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (zoom || e.target instanceof HTMLVideoElement) return;
      if (e.key === "ArrowRight") choose(pos + 1);
      if (e.key === "ArrowLeft") choose(pos - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <section className="page media-page mc-viewer" aria-label="Media viewer">
      <header className="bar">
        <IconButton label="Back" icon={ArrowLeft} onClick={back} />
        <div className="min-w-0 grow">
          <h1>{msg.own ? "You" : db.name}</h1>
          <div className="text-xs text-white/80 truncate">
            {day(msg.at)} · {time(msg.at)}
          </div>
        </div>
        {!movie(msg) && !broken && (
          <IconButton
            label={zoom ? "Zoom out" : "Zoom in"}
            icon={zoom ? ZoomOut : ZoomIn}
            disabled={!url}
            onClick={() => setZoom(!zoom)}
          />
        )}
        {!msg.once && url && (
          <a
            className="grid size-12 shrink-0 place-items-center rounded-full"
            download={msg.name || "Duet"}
            aria-label="Download"
            href={url}
          >
            <Download size={22} />
          </a>
        )}
      </header>
      <div
        key={msg.id}
        className="grow min-h-0 overflow-auto"
        style={{ touchAction: zoom ? "pan-x pan-y" : "pan-y" }}
        ref={stage}
        onTouchStart={(e) => {
          const t = e.touches[0];
          origin.current =
            e.touches.length === 1 &&
            !zoom &&
            (!movie(msg) ||
              t.clientY < e.currentTarget.getBoundingClientRect().bottom - 54)
              ? { x: t.clientX, y: t.clientY }
              : null;
        }}
        onTouchCancel={() => {
          origin.current = null;
        }}
        onTouchEnd={(e) => {
          if (!origin.current) return;
          const t = e.changedTouches[0],
            dx = t.clientX - origin.current.x,
            dy = t.clientY - origin.current.y;
          origin.current = null;
          if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.5)
            choose(pos - Math.sign(dx));
        }}
      >
        {broken || !url ? (
          <div
            className="h-full flex flex-col gap-3 items-center justify-center text-center p-4"
            role="status"
          >
            <ImageOff />
            {broken ? "Media unavailable on this device" : "Opening…"}
          </div>
        ) : movie(msg) ? (
          <video
            className="size-full"
            aria-label={summary(msg)}
            src={url}
            controls
            autoPlay
            playsInline
            controlsList={msg.once ? "nodownload" : undefined}
            onError={() => fail(true)}
          />
        ) : (
          <img
            src={url}
            className={
              zoom
                ? "max-w-none w-[220%] h-[220%] object-contain"
                : "size-full object-contain"
            }
            alt={msg.text || msg.name || "Media"}
            onDoubleClick={() => setZoom(!zoom)}
            onError={() => fail(true)}
          />
        )}
      </div>
      <footer className="bottomsafe pt-2 shrink-0 text-center">
        {msg.text && (
          <p className="max-h-[12dvh] overflow-auto break-words whitespace-pre-wrap px-4">
            {msg.text}
          </p>
        )}
        {msg.once ? (
          <p className="px-4 py-3 text-sm">
            View once demo · This preview closes when you go back.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-center gap-4 text-sm">
              <span className="text-white/75 tabular-nums" aria-live="polite">
                {pos + 1} of {media.length}
              </span>
              <button
                className="min-h-12 text-[#aaebc9]"
                onClick={() => jump(msg.id)}
              >
                Go to message
              </button>
            </div>
            <div ref={strip} className="flex gap-1 px-3 overflow-x-auto">
              {media.map((m, i) => (
                <button
                  key={m.id}
                  aria-label={"Show " + summary(m) + ", " + (i + 1)}
                  aria-current={i === pos}
                  className="relative shrink-0 size-13 rounded-lg overflow-hidden border-2 border-transparent opacity-65 aria-current:border-[#aaebc9] aria-current:opacity-100"
                  onClick={() => choose(i)}
                >
                  <Thumb m={m} />
                </button>
              ))}
            </div>
          </>
        )}
      </footer>
    </section>
  );
}

// The registry unmounts the gallery while a viewer covers it. Scope its position
// to that history entry, so a new visit or a reset starts on Photos.
const positions = new WeakMap<object, { tab: string; scroll: number }>();
export function Gallery() {
  const { db, view, go, jump } = useDuet();
  const [tab, change] = useState(positions.get(view)?.tab ?? "Photos");
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pane = root.current?.parentElement;
    if (!pane) return;
    pane.scrollTop = positions.get(view)?.scroll ?? 0;
  }, [view]);
  const entries = db.msgs
    .filter(
      (m) =>
        !m.once &&
        ((groups[tab].includes(m.type) && (m.type !== "sticker" || m.src)) ||
          (tab === "Links" && /https?:\/\//i.test(m.text))),
    )
    .reverse();
  const grid = tab === "Photos" || tab === "Videos";
  const period = (m: Msg) =>
    m.at >= date(6, 0, 0)
      ? "Last 7 days"
      : new Date(m.at).toLocaleDateString(undefined, {
          month: "long",
          year: "numeric",
        });
  const grouped = new Map<string, Msg[]>();
  for (const m of entries) {
    const k = period(m);
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k)!.push(m);
  }
  function open(m: Msg) {
    positions.set(view, {
      tab,
      scroll: root.current?.parentElement?.scrollTop ?? 0,
    });
    go("viewer", m);
  }
  return (
    <Page title="Shared media">
      <Tabs
        ref={root}
        value={tab}
        onValueChange={(t) => {
          change(t);
          root.current?.parentElement?.scrollTo(0, 0);
        }}
        className="mc-gallery"
      >
        <TabsList
          variant="line"
          aria-label="Shared media filters"
          className="sticky top-0 z-10 bg-background w-full min-h-13 px-1 rounded-none gap-0"
        >
          {Object.keys(groups).map((t) => (
            <TabsTrigger
              value={t}
              key={t}
              className="px-0 min-w-0 text-[13px] text-muted-foreground data-[state=active]:text-primary after:bg-primary"
            >
              {t}
            </TabsTrigger>
          ))}
        </TabsList>
        {Object.keys(groups).map((t) => (
          <TabsContent value={t} key={t} className="px-1.5 pb-4">
            {!entries.length ? (
              <div className="flex flex-col items-center py-14 text-center gap-4">
                <span className="rounded-full bg-outgoing text-primary size-16 grid place-items-center">
                  <FolderOpen size={30} />
                </span>
                <h2>No {tab.toLowerCase()} yet</h2>
                <p className="caption max-w-60">
                  Items shared in this chat appear here. View-once items are
                  excluded.
                </p>
                <Button onClick={() => go("attach")}>Share something</Button>
              </div>
            ) : (
              Array.from(grouped, ([key, items]) => (
                <div key={key}>
                  <h3 className="px-2 py-3">{key}</h3>
                  <div
                    className={
                      grid ? "grid grid-cols-3 gap-1" : "surface divide-y"
                    }
                  >
                    {items.map((m) =>
                      grid ? (
                        <button
                          className="relative rounded-md overflow-hidden aspect-square bg-card"
                          aria-label={summary(m)}
                          key={m.id}
                          onClick={() => open(m)}
                        >
                          <Thumb m={m} />
                        </button>
                      ) : (
                        <Entry
                          key={m.id}
                          msg={m}
                          tab={tab}
                          jump={() => jump(m.id)}
                        />
                      ),
                    )}
                  </div>
                </div>
              ))
            )}
          </TabsContent>
        ))}
      </Tabs>
    </Page>
  );
}
function Entry({
  msg: m,
  tab,
  jump,
}: {
  msg: Msg;
  tab: string;
  jump: () => void;
}) {
  const isFile = tab === "Files";
  const url = useSrc(isFile ? m.src : undefined);
  const Icon = isFile ? FileText : tab === "Links" ? Link : Music;
  return (
    <div className="flex items-center pr-1">
      <button className="row min-w-0" onClick={jump}>
        <Icon className="text-primary shrink-0" size={20} />
        <span className="min-w-0 grow">
          <span className="block truncate font-medium">
            {tab === "Links" ? m.text : m.name || summary(m)}
          </span>
          <span className="block text-sm text-muted-foreground">
            {day(m.at)} · {time(m.at)}
            {m.duration ? " · " + clock(m.duration) : ""}
          </span>
        </span>
        {!isFile && <ChevronRight size={18} />}
      </button>
      {isFile &&
        (url ? (
          <a
            className="shrink-0 grid place-items-center size-12 text-primary"
            href={url}
            download={m.name || "Duet"}
            aria-label={"Download " + m.name}
          >
            <Download size={20} />
          </a>
        ) : (
          <small>Unavailable</small>
        ))}
    </div>
  );
}
