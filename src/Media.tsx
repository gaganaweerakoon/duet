import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Image,
  Camera,
  Music,
  Mic,
  FileText,
  Sticker,
  Smile,
  Pencil,
  Play,
  Pause,
  Video,
  Trash2,
  Send,
  Circle,
  CheckCircle2,
  Upload,
  ArrowLeft,
  Download,
  FolderOpen,
  X,
  ZoomIn,
  ZoomOut,
  ImagePlus,
} from "lucide-react";
import { Drawer, Page, IconButton, useTimer } from "./common";
import {
  clock,
  useDuet,
  summary,
  type Msg,
  type Payload,
  saveBlob,
  picture,
  stickerList,
  useSrc,
  library,
  day,
  date,
} from "./model";
import { cn } from "./lib/utils";

export function Attach() {
  const { go, send, home, view, db, patch, reply, selectReply } = useDuet();
  const pick = useRef<HTMLInputElement>(null);
  const [q, search] = useState("");
  const [saving, busy] = useState(false);
  const read = async (f: File) => {
    if (f.size > 45_000_000)
      return void toast("Choose a file under 45 MB for this demo");
    busy(true);
    try {
      const src = await saveBlob(f);
      if (view.name === "stickers") {
        patch({ stickers: [src, ...db.stickers] });
        toast("Added to your stickers");
        return;
      }
      const type = f.type.startsWith("video/")
        ? "video"
        : f.type.startsWith("image/")
          ? "photo"
          : f.type.startsWith("audio/")
            ? "audio"
            : "file";
      go("preview", { src, type, name: f.name, size: f.size }, true);
    } catch {
      toast.error("Could not read this file");
    } finally {
      busy(false);
    }
  };
  function picker(accept: string, capture = false) {
    const p = pick.current!;
    p.value = "";
    p.accept = accept;
    if (capture) p.setAttribute("capture", "environment");
    else p.removeAttribute("capture");
    p.click();
  }
  const sticker = (p: Payload) => {
    send({ ...p, reply: reply || undefined });
    selectReply("");
    home();
  };
  const items = [
    { name: "Gallery", icon: Image, fn: () => go("photos") },
    { name: "Camera", icon: Camera, fn: () => go("camera") },
    { name: "File", icon: FileText, fn: () => picker("*/*") },
    { name: "Audio", icon: Music, fn: () => picker("audio/*") },
    { name: "Voice", icon: Mic, fn: () => go("record", false) },
    { name: "Stickers", icon: Sticker, fn: () => go("stickers") },
    { name: "GIFs", icon: Smile, fn: () => go("gifs") },
    { name: "Draw", icon: Pencil, fn: () => go("draw") },
  ];
  return (
    <Drawer
      title={
        (
          {
            photos: "Gallery",
            attach: "Share",
            camera: "Camera",
            stickers: "Stickers",
            gifs: "GIFs",
          } as Record<string, string>
        )[view.name]
      }
    >
      <input
        type="file"
        ref={pick}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) read(f);
        }}
      />
      {saving && <div className="p-3">Saving on this device…</div>}
      {view.name === "attach" ? (
        <div className="grid grid-cols-4 gap-y-6 py-4">
          {items.map(({ name, icon: Icon, fn }) => (
            <button
              key={name}
              className="grid justify-items-center gap-2 font-medium text-sm"
              onClick={fn}
            >
              <span className="size-14 bg-outgoing rounded-full grid place-items-center text-primary">
                <Icon size={23} />
              </span>
              {name}
            </button>
          ))}
        </div>
      ) : view.name === "camera" ? (
        <div className="grid gap-4 px-2">
          <div className="rounded-2xl overflow-hidden relative">
            <img
              src={picture("bay")}
              alt="Sample beach"
              className="w-full max-h-64 object-cover"
            />
            <button
              className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-[#102F29]/85 text-white text-sm font-medium rounded-full px-4 py-3 whitespace-nowrap"
              onClick={() =>
                go("preview", { type: "photo", src: picture("bay") }, true)
              }
            >
              Use sample photo
            </button>
          </div>
          <Button onClick={() => picker("image/*", true)}>
            <Camera />
            Take photo
          </Button>
          <Button variant="secondary" onClick={() => picker("video/*", true)}>
            <Video />
            Record video
          </Button>
          <p className="caption">
            Uses your device’s camera or file picker. Only choose test media.
          </p>
        </div>
      ) : view.name === "photos" ? (
        <div className="px-2">
          <Button
            className="w-full mb-4"
            onClick={() => picker("image/*,video/*")}
          >
            <Upload />
            Choose from device
          </Button>
          <h3>Sample photos</h3>
          <div className="grid grid-cols-3 gap-1 mt-3">
            {library.map((n) => (
              <button
                key={n}
                onClick={() =>
                  go("preview", { src: picture(n), type: "photo" }, true)
                }
              >
                <img
                  src={picture(n)}
                  alt={n}
                  className="rounded-lg w-full object-cover aspect-square"
                />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="px-1">
          <Input
            placeholder={"Search " + view.name}
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {view.name === "stickers" ? (
            <>
              <div className="grid grid-cols-4 my-3">
                {db.stickers.map((src) => (
                  <StickerItem key={src} src={src} />
                ))}
                {stickerList
                  .filter(([, s]) => s.includes(q.toLowerCase()))
                  .map(([e, s]) => (
                    <button
                      aria-label={s}
                      key={e}
                      className="text-[40px] aspect-square"
                      onClick={() => sticker({ type: "sticker", text: e })}
                    >
                      {e}
                    </button>
                  ))}
              </div>
              <Button
                className="w-full"
                onClick={() => picker("image/webp,image/png,image/gif")}
              >
                <ImagePlus />
                Import sticker
              </Button>
              <p className="caption py-3">
                Choose an accessible WhatsApp WebP, PNG or GIF file.
              </p>
            </>
          ) : (
            <>
              <div className="grid grid-cols-3 my-4 gap-2">
                {["heart", "sun", "party", "kiss", "love", "flower"]
                  .filter((n) => n.includes(q.toLowerCase()))
                  .map((n) => (
                    <button
                      key={n}
                      onClick={() =>
                        sticker({ type: "sticker", src: "/gifs/" + n + ".gif" })
                      }
                    >
                      <img
                        className="rounded-xl"
                        alt={n}
                        src={"/gifs/" + n + ".gif"}
                      />
                    </button>
                  ))}
              </div>
              <Button
                className="w-full"
                variant="secondary"
                onClick={() => picker("image/gif")}
              >
                Choose your GIF
              </Button>
            </>
          )}
        </div>
      )}
    </Drawer>
  );
}
function StickerItem({ src }: { src: string }) {
  const { send, home, reply, selectReply } = useDuet(),
    url = useSrc(src);
  return (
    <button
      onClick={() => {
        send({ type: "sticker", src, reply: reply || undefined });
        selectReply("");
        home();
      }}
    >
      <img
        className="aspect-square object-contain p-2"
        alt="Imported sticker"
        src={url}
      />
    </button>
  );
}
export function Preview() {
  const { view, send, home, back, reply, selectReply } = useDuet();
  const { type, src, name, size } = view.value;
  const url = useSrc(src);
  const [caption, write] = useState(""),
    [once, toggle] = useState(false),
    [high, setHigh] = useState(true);
  const photo = type === "photo",
    video = type === "video",
    visual = photo || video;
  return (
    <section className="page media-page">
      <header className="bar">
        <IconButton label="Cancel" icon={X} onClick={back} />
        <h1>Send {type}</h1>
      </header>
      <div className="flex flex-col grow min-h-0 overflow-y-auto">
        <div className="flex-1 min-h-36 flex items-center justify-center overflow-hidden">
          {photo ? (
            <img
              className="w-full h-full object-contain"
              src={url}
              alt="Preview"
            />
          ) : video ? (
            <video className="w-full h-full" src={url} controls playsInline />
          ) : type === "audio" ? (
            <audio controls src={url} />
          ) : (
            <p className="text-center break-all">
              <FileText size={60} className="mx-auto mb-4" />
              {name}
            </p>
          )}
        </div>
        {visual && (
          <div className="px-5 shrink-0 pt-4">
            {["High quality", "Original"].map((s, i) => (
              <button
                className="flex gap-4 text-left items-center w-full py-2"
                key={s}
                onClick={() => setHigh(!i)}
              >
                {high === !i ? (
                  <CheckCircle2 className="text-[#AAEBC9]" />
                ) : (
                  <Circle />
                )}
                <div>
                  <b>{s}</b>
                  <div className="text-white/75 text-xs mt-1">
                    {!size
                      ? (i ? "4.6 MB · 4032 × 2688" : "748 KB · 2560 × 1707") +
                        " · Example"
                      : i
                        ? (size / 1e6).toFixed(2) + " MB"
                        : "Optimized size preview · No compression in demo"}
                  </div>
                </div>
              </button>
            ))}
            <button
              className="flex gap-3 items-center w-full py-3 border-t border-white/20 mt-2"
              onClick={() => toggle(!once)}
            >
              {once ? <CheckCircle2 className="text-[#AAEBC9]" /> : <Circle />}
              View once {once && <small>Demo only</small>}
            </button>
          </div>
        )}
      </div>
      <div className="p-3 flex items-center gap-2 bottomsafe">
        {visual ? (
          <Input
            disabled={once}
            value={once ? "" : caption}
            onChange={(e) => write(e.target.value)}
            placeholder="Add a caption"
            className="bg-white/10 rounded-full border-0 text-white placeholder:text-white/60"
          />
        ) : (
          <span className="grow truncate">{name}</span>
        )}
        <IconButton
          label="Send attachment"
          icon={Send}
          className="bg-[#AAEBC9] text-[#102F29]"
          onClick={() => {
            send({
              type,
              src,
              name,
              text: once ? "" : caption,
              once,
              quality: high ? "High quality" : "Original",
              reply: reply || undefined,
            });
            selectReply("");
            home();
          }}
        />
      </div>
    </section>
  );
}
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
