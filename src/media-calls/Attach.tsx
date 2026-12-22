import { useRef, useState } from "react";
import {
  Camera,
  FileText,
  Image,
  ImagePlus,
  Mic,
  Music,
  Pencil,
  Play,
  Search,
  Smile,
  Sticker,
  Upload,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer } from "../common";
import { library, picture, stickerList, useDuet, useSrc } from "../model";
import { maxBytes } from "./local";
import sampleVideo from "./shore.webm";

export type Attachment = {
  type: "photo" | "video" | "audio" | "file" | "sticker";
  name?: string;
  src?: string;
  file?: File;
  text?: string;
  importSticker?: boolean;
  gif?: boolean;
};

const titles: Record<string, string> = {
  attach: "Share",
  photos: "Gallery",
  camera: "Camera",
  stickers: "Stickers",
  gifs: "GIFs",
};
const gifs = ["heart", "sun", "party", "kiss", "love", "flower"];

export function Attach() {
  const { view, db, go } = useDuet();
  const input = useRef<HTMLInputElement>(null);
  const [query, search] = useState("");
  const [error, warn] = useState("");
  const [filter, setFilter] = useState("All");
  const q = query.trim().toLowerCase();
  const stickers = view.name === "stickers",
    gif = view.name === "gifs";
  const show = (item: Attachment) => go("preview", item);
  function picker(accept: string, capture = false) {
    const p = input.current!;
    warn("");
    p.value = "";
    p.accept = accept;
    if (capture) p.setAttribute("capture", "environment");
    else p.removeAttribute("capture");
    p.click();
  }
  function choose(file: File) {
    if (!file.size) return warn("This file is empty. Choose another.");
    if (file.size > maxBytes)
      return warn("This file exceeds 45 MB. Choose a smaller file.");
    const mime = file.type.toLowerCase();
    const type =
      stickers || gif
        ? "sticker"
        : mime.startsWith("image/")
          ? "photo"
          : mime.startsWith("video/")
            ? "video"
            : mime.startsWith("audio/")
              ? "audio"
              : "file";
    if (input.current?.accept === "audio/*" && type !== "audio")
      return warn("Choose an audio file such as MP3.");
    if (
      ["camera", "photos"].includes(view.name) &&
      type !== "photo" &&
      type !== "video"
    )
      return warn("Choose a photo or video.");
    show({ type, file, name: file.name, importSticker: stickers, gif });
  }
  const actions = [
    { name: "Gallery", icon: Image, select: () => go("photos") },
    { name: "Camera", icon: Camera, select: () => go("camera") },
    { name: "File", icon: FileText, select: () => picker("*/*") },
    { name: "Audio", icon: Music, select: () => picker("audio/*") },
    { name: "Voice", icon: Mic, select: () => go("record", false) },
    { name: "Stickers", icon: Sticker, select: () => go("stickers") },
    { name: "GIFs", icon: Smile, select: () => go("gifs") },
    { name: "Draw", icon: Pencil, select: () => go("draw") },
  ];
  const matches = stickerList.filter(([, name]) => name.includes(q));
  const saved = db.stickers.filter(() => "imported sticker".includes(q));
  const results = gifs.filter((name) => name.includes(q));
  const sample = () =>
    show({ type: "video", src: sampleVideo, name: "Shore.webm" });
  const photo = (n: string) => show({ type: "photo", src: picture(n) });
  return (
    <Drawer title={titles[view.name]}>
      <div className="mc-share px-1 pb-2">
        <input
          className="hidden"
          type="file"
          aria-label="Choose attachment"
          ref={input}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) choose(f);
          }}
        />
        {error && (
          <p role="alert" className="text-destructive text-sm p-3">
            {error}
          </p>
        )}
        {view.name === "attach" ? (
          <>
            <div className="grid grid-cols-4 gap-y-6 pt-3 pb-5">
              {actions.map(({ name, icon: Icon, select }) => (
                <button
                  key={name}
                  className="grid justify-items-center gap-2 text-sm font-medium"
                  onClick={select}
                >
                  <span className="grid place-items-center rounded-full bg-outgoing size-14 text-primary">
                    <Icon size={23} />
                  </span>
                  {name}
                </button>
              ))}
            </div>
            <p className="caption text-center">
              Local demo · Test files up to 45 MB
            </p>
          </>
        ) : view.name === "camera" ? (
          <div className="grid gap-3">
            <div className="relative">
              <img
                src={picture("bay")}
                className="object-cover w-full max-h-56 rounded-2xl"
                alt="Sample beach"
              />
              <button
                className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-[#102f29]/90 text-white px-5 min-h-12 rounded-full text-sm font-medium whitespace-nowrap"
                onClick={() => photo("bay")}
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
            <Button variant="outline" onClick={sample}>
              <Play />
              Use sample video
            </Button>
            <p className="caption">
              Capture opens your camera or device picker. Use test media up to
              45 MB.
            </p>
          </div>
        ) : view.name === "photos" ? (
          <>
            <Button
              className="w-full"
              onClick={() => picker("image/*,video/*")}
            >
              <Upload />
              Choose from device
            </Button>
            <div className="flex items-center justify-between mt-4 mb-2">
              <h3>Samples</h3>
              <div className="flex gap-1">
                {["All", "Photos", "Videos"].map((t) => (
                  <button
                    key={t}
                    aria-pressed={filter === t}
                    onClick={() => setFilter(t)}
                    className="px-2 min-w-12 min-h-12 text-sm rounded-full aria-pressed:bg-outgoing aria-pressed:text-primary"
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {filter !== "Photos" && (
                <button
                  aria-label="Sample video"
                  onClick={sample}
                  className="relative"
                >
                  <img
                    className="aspect-square rounded-lg object-cover"
                    src={picture("sea")}
                    alt=""
                  />
                  <span className="absolute bottom-1 left-1 flex gap-1 items-center text-xs px-2 py-1 rounded-full bg-black/70 text-white">
                    <Play size={12} fill="currentColor" />
                    0:04
                  </span>
                </button>
              )}
              {filter !== "Videos" &&
                library.map((n) => (
                  <button key={n} onClick={() => photo(n)}>
                    <img
                      src={picture(n)}
                      alt={n}
                      className="w-full aspect-square rounded-lg object-cover"
                    />
                  </button>
                ))}
            </div>
          </>
        ) : (
          <>
            <div className="relative mb-3">
              <Search
                className="absolute left-3 top-3.5 text-muted-foreground"
                size={19}
              />
              <Input
                className="rounded-full pl-10"
                aria-label={"Search " + view.name}
                placeholder={"Search " + view.name}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <div
              className={
                stickers ? "grid grid-cols-4 gap-1" : "grid grid-cols-3 gap-2"
              }
            >
              {stickers ? (
                <>
                  {saved.map((src, i) => (
                    <Saved
                      key={src}
                      src={src}
                      index={i}
                      onClick={() => show({ type: "sticker", src })}
                    />
                  ))}
                  {matches.map(([text, name]) => (
                    <button
                      key={name}
                      aria-label={name}
                      className="aspect-square text-[38px]"
                      onClick={() => show({ type: "sticker", text })}
                    >
                      {text}
                    </button>
                  ))}
                </>
              ) : (
                results.map((n) => (
                  <button
                    key={n}
                    onClick={() =>
                      show({
                        type: "sticker",
                        gif: true,
                        src: "/gifs/" + n + ".gif",
                      })
                    }
                  >
                    <img
                      className="rounded-xl w-full"
                      alt={n}
                      src={"/gifs/" + n + ".gif"}
                    />
                  </button>
                ))
              )}
            </div>
            {!(stickers ? matches.length + saved.length : results.length) && (
              <p role="status" className="text-center py-6">
                No matches. Try a different search.
              </p>
            )}
            <Button
              className="w-full mt-4"
              variant="secondary"
              onClick={() =>
                picker(
                  stickers ? "image/webp,image/png,image/gif" : "image/gif",
                )
              }
            >
              <ImagePlus />
              {stickers ? "Import sticker" : "Choose your GIF"}
            </Button>
            <p className="caption pt-2 text-center">
              {stickers ? "WebP, PNG or GIF" : "GIF"} · Up to 45 MB
            </p>
          </>
        )}
      </div>
    </Drawer>
  );
}
function Saved({
  src,
  index,
  onClick,
}: {
  src: string;
  index: number;
  onClick: () => void;
}) {
  const url = useSrc(src);
  return (
    <button onClick={onClick} aria-label={"Imported sticker " + (index + 1)}>
      <img
        src={url}
        className="aspect-square object-contain"
        alt="Imported sticker"
      />
    </button>
  );
}
