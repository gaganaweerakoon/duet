import { useRef, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Play,
  Pause,
  Mic,
  Video,
  Send,
  Trash2,
  ArrowLeft,
  Download,
  ZoomIn,
  ZoomOut,
  FileText,
  FolderOpen,
} from "lucide-react";
import { Drawer, Page, IconButton, useTimer } from "./common";
import {
  useDuet,
  clock,
  saveBlob,
  summary,
  useSrc,
  day,
  date,
  type Msg,
} from "./model";
import { cn } from "./lib/utils";
import "./media-calls/media.css";
export { Attach } from "./media-calls/Attach";
export { Preview } from "./media-calls/Preview";

export function Viewer() {
  const { view, db, back, jump } = useDuet(),
    m = view.value as Msg;
  const [zoom, setZoom] = useState(false);
  const media = m.once
    ? [m]
    : db.msgs.filter(
        (a) =>
          !a.once &&
          a.src &&
          ["photo", "art", "video", "round", "sticker"].includes(a.type),
      );
  const [pos, choose] = useState(
    Math.max(
      media.findIndex((a) => a.id === m.id),
      0,
    ),
  );
  const msg = media[pos] || m,
    url = useSrc(msg.src);
  const tx = useRef(0),
    video = ["round", "video"].includes(msg.type);
  return (
    <section className="page media-page">
      <header className="bar">
        <IconButton label="Back" icon={ArrowLeft} onClick={back} />
        <div className="grow">
          <h1>{msg.own ? "You" : db.name}</h1>
          <span className="text-sm">
            {day(msg.at)} ·{" "}
            {new Date(msg.at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </div>
        {!video && (
          <IconButton
            label={zoom ? "Zoom out" : "Zoom in"}
            icon={zoom ? ZoomOut : ZoomIn}
            onClick={() => setZoom(!zoom)}
          />
        )}
        {!msg.once && (
          <a
            href={url}
            download={msg.name || "Duet"}
            className="size-12 grid place-items-center"
            aria-label="Download"
          >
            <Download size={21} />
          </a>
        )}
      </header>
      <div
        className="grow min-h-0 overflow-auto"
        onTouchStart={(e) => (tx.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - tx.current;
          if (Math.abs(dx) > 55 && !zoom)
            choose(
              Math.min(media.length - 1, Math.max(0, pos - Math.sign(dx))),
            );
        }}
      >
        {video ? (
          <video
            className="w-full h-full"
            src={url}
            controls
            autoPlay
            playsInline
          />
        ) : (
          <img
            alt={msg.text || "Media"}
            src={url}
            onDoubleClick={() => setZoom(!zoom)}
            className={cn(
              "max-w-none object-contain",
              zoom ? "w-[185%] min-h-full" : "w-full h-full",
            )}
          />
        )}
      </div>
      <div className="p-4 flex flex-col items-center text-center bottomsafe">
        <p className="max-h-24 overflow-auto break-words">{msg.text}</p>
        {msg.once ? (
          <p className="text-sm py-4">
            View once · This preview closes when you go back.
          </p>
        ) : (
          <>
            <button
              className="p-3 text-[#AAEBC9] text-sm"
              onClick={() => jump(msg.id)}
            >
              Go to message
            </button>
            <div className="flex gap-1 overflow-auto max-w-full">
              {media.map((it, i) => (
                <button
                  key={it.id}
                  className={cn(
                    "shrink-0 border-2 rounded-lg overflow-hidden",
                    i === pos
                      ? "border-[#AAEBC9]"
                      : "border-transparent opacity-60",
                  )}
                  onClick={() => {
                    choose(i);
                    setZoom(false);
                  }}
                >
                  <Thumb m={it} small />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
function Thumb({ m, small = false }: { m: Msg; small?: boolean }) {
  const src = useSrc(m.src);
  const cls = cn("object-cover aspect-square", small ? "size-10" : "w-full");
  return m.type === "video" || m.type === "round" ? (
    <div className="relative">
      <video muted playsInline className={cls} src={src} />
      <Play className="play-overlay" fill="white" />
    </div>
  ) : (
    <img className={cls} alt={summary(m)} src={src} />
  );
}
export function Gallery() {
  const { db, go, jump } = useDuet();
  const [tab, choose] = useState("Photos");
  const groups: Record<string, string[]> = {
    Photos: ["photo", "art"],
    Videos: ["video", "round"],
    Files: ["file"],
    Audio: ["audio", "song"],
    Links: [],
  };
  const entries = db.msgs
    .filter(
      (m) =>
        !m.once &&
        (groups[tab].includes(m.type) ||
          (tab === "Links" && /https?:\/\//.test(m.text))),
    )
    .reverse();
  const type = tab === "Photos" || tab === "Videos";
  const period = (m: Msg) =>
    m.at >= date(6, 0, 0)
      ? "Last 7 days"
      : new Date(m.at).toLocaleDateString(undefined, {
          month: "long",
          year: "numeric",
        });
  return (
    <Page title="Shared media">
      <Tabs value={tab} onValueChange={choose}>
        <TabsList
          variant="line"
          className="flex w-full sticky top-0 bg-card rounded-none min-h-13 z-10 px-2"
        >
          {Object.keys(groups).map((t) => (
            <TabsTrigger
              value={t}
              key={t}
              className="px-1 data-[state=active]:text-primary after:bg-primary"
            >
              {t}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="px-2 pb-6">
          {!entries.length && (
            <div className="grid justify-items-center text-center py-20 gap-4">
              <FolderOpen size={42} className="text-primary" />
              <h2>No {tab.toLowerCase()} yet</h2>
              <Button onClick={() => go("attach")}>Share something</Button>
            </div>
          )}
          {Array.from(new Set(entries.map(period))).map((d) => (
            <div key={d}>
              <h3 className="px-2 py-3">{d}</h3>
              <div className={type ? "grid grid-cols-3 gap-1" : "space-y-1"}>
                {entries
                  .filter((m) => period(m) === d)
                  .map((m) =>
                    type ? (
                      <button
                        className="rounded-lg overflow-hidden"
                        key={m.id}
                        onClick={() => go("viewer", m)}
                      >
                        <Thumb m={m} />
                      </button>
                    ) : (
                      <button
                        className="row bg-card"
                        key={m.id}
                        onClick={() => jump(m.id)}
                      >
                        <FileText />
                        <span className="truncate">{summary(m)}</span>
                      </button>
                    ),
                  )}
              </div>
            </div>
          ))}
        </div>
      </Tabs>
    </Page>
  );
}
export function Record() {
  const { view, send, home, back, reply, selectReply } = useDuet();
  const round = !!view.value;
  const [status, change] = useState<
    "idle" | "pending" | "recording" | "paused" | "ready"
  >("idle");
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    el = useRef<HTMLVideoElement>(null);
  const [blob, result] = useState<Blob>(),
    [url, source] = useState("");
  const live = useRef(true);
  const seconds = useTimer(status === "recording");
  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    if (el.current) el.current.srcObject = null;
  };
  useEffect(
    () => () => {
      live.current = false;
      stop();
    },
    [],
  );
  useEffect(() => {
    if (blob) {
      const src = URL.createObjectURL(blob);
      source(src);
      return () => URL.revokeObjectURL(src);
    }
  }, [blob]);
  async function start() {
    change("pending");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: round ? { facingMode: "user" } : false,
      });
      stream.current = s;
      if (!live.current) {
        stop();
        return;
      }
      if (el.current) el.current.srcObject = s;
      const r = new MediaRecorder(s);
      recorder.current = r;
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        if (live.current) {
          result(new Blob(chunks, { type: r.mimeType }));
          change("ready");
        }
        stop();
      };
      r.start();
      change("recording");
    } catch {
      stop();
      change("idle");
      toast(
        "Recording unavailable. Allow access in your browser or use a sample.",
      );
    }
  }
  useEffect(() => {
    if (seconds >= 60 && recorder.current?.state === "recording")
      recorder.current.stop();
  }, [seconds]);
  async function finish() {
    try {
      send({
        type: round ? "round" : "audio",
        src: blob ? await saveBlob(blob) : "/shore.mp3",
        duration: blob ? seconds : 18,
        reply: reply || undefined,
      });
      selectReply("");
      home();
    } catch {
      toast("Unable to store recording");
    }
  }
  return (
    <Drawer title={round ? "Video message" : "Voice message"}>
      <div className="grid justify-items-center gap-4 py-4">
        {round && (
          <video
            className="size-48 rounded-full object-cover bg-black"
            ref={el}
            muted={status !== "ready"}
            src={url || undefined}
            autoPlay={status !== "ready"}
            controls={status === "ready"}
            playsInline
          />
        )}
        {status === "idle" ? (
          <>
            <p className="text-sm text-muted-foreground px-3 text-center">
              Record up to one minute on this phone. Use test content only.
            </p>
            <Button onClick={start}>
              {round ? <Video /> : <Mic />}Start recording
            </Button>
            {!round && (
              <Button variant="secondary" onClick={finish}>
                Send sample audio
              </Button>
            )}
          </>
        ) : status === "pending" ? (
          <p>Waiting for permission…</p>
        ) : (
          <>
            <p className="font-mono text-2xl">{clock(seconds)}</p>
            {status === "ready" && !round && (
              <audio src={url} controls className="max-w-full" />
            )}
            <div className="flex gap-3">
              <IconButton label="Discard" icon={Trash2} onClick={back} />
              {status === "ready" ? (
                <Button onClick={finish}>
                  <Send />
                  Send recording
                </Button>
              ) : (
                <>
                  <IconButton
                    icon={status === "paused" ? Play : Pause}
                    label={status === "paused" ? "Resume" : "Pause"}
                    onClick={() => {
                      if (status === "paused") {
                        recorder.current?.resume();
                        change("recording");
                      } else {
                        recorder.current?.pause();
                        change("paused");
                      }
                    }}
                  />
                  <Button onClick={() => recorder.current?.stop()}>
                    Finish
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
