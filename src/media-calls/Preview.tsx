import { useFinishMedia } from "./navigation";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Circle,
  FileText,
  Send,
  X,
  ImagePlus,
} from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { IconButton } from "../common";
import { useSrc, saveBlob, useDuet, clock } from "../model";
import type { Attachment } from "./Attach";
import { imageFormat, sizePhoto, type Sizes, type Photo } from "./photo";
import { bytes, useCommit, useLocalURL } from "./local";

type Details = {
  size: number;
  photos?: Sizes;
  duration?: number;
  width?: number;
  height?: number;
};

function metadata(url: string, type: "audio" | "video", signal: AbortSignal) {
  return new Promise<Partial<Details>>((resolve, reject) => {
    const el = document.createElement(type);
    const timer = setTimeout(fail, 15000);
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", fail);
      el.onloadeddata = null;
      el.onerror = null;
      el.removeAttribute("src");
      el.load();
    }
    function fail() {
      cleanup();
      reject(
        new Error("This " + type + " file is damaged or unsupported here."),
      );
    }
    signal.addEventListener("abort", fail);
    el.onerror = fail;
    el.onloadeddata = () => {
      const video = el instanceof HTMLVideoElement ? el : undefined;
      if (video && !video.videoWidth) return fail();
      const info = {
        width: video?.videoWidth,
        height: video?.videoHeight,
        duration: Number.isFinite(el.duration)
          ? Math.max(1, Math.round(el.duration))
          : undefined,
      };
      cleanup();
      resolve(info);
    };
    el.preload = "auto";
    el.muted = true;
    el.src = url;
  });
}

async function inspect(
  item: Attachment,
  url: string,
  signal: AbortSignal,
): Promise<Details> {
  const { type, file, gif } = item;
  const blob: Blob =
    file ??
    (await fetch(url, { signal }).then<Blob>((r) => {
      if (!r.ok) throw Error();
      return r.blob();
    }));
  signal.throwIfAborted();
  const size = blob.size;
  if (type === "file") return { size };
  if (type === "audio" || type === "video")
    return { size, ...(await metadata(url, type, signal)) };
  const format = await imageFormat(blob);
  if (
    type === "sticker" &&
    (!format || format === "jpeg" || (gif && format !== "gif"))
  )
    throw Error(
      gif ? "Choose a GIF image." : "Choose a WebP, PNG or GIF sticker.",
    );
  if (!format) throw Error("Unsupported photo. Choose JPEG, PNG, GIF or WebP.");
  const image = new Image();
  image.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject();
      if (image.complete) image.naturalWidth ? resolve() : reject();
    });
    if (image.naturalWidth * image.naturalHeight > 48_000_000)
      throw Error("large");
    await image.decode();
  } catch (e) {
    throw Error(
      e instanceof Error && e.message === "large"
        ? "Choose an image up to 48 megapixels."
        : "This image could not be decoded. Choose another.",
    );
  }
  signal.throwIfAborted();
  return {
    size,
    photos: type === "photo" ? await sizePhoto(image, blob, signal) : undefined,
  };
}

const describe = ({ width, height, blob }: Photo) =>
  bytes(blob.size) + "  ·  " + width + " × " + height;

export function Preview() {
  const finishMedia = useFinishMedia();
  const { view, send, patch, back, reply, selectReply } = useDuet();
  const item = view.value as Attachment;
  const { name, src, type, file, gif, importSticker } = item;
  const visual = type === "photo" || type === "video";
  const local = useLocalURL(file),
    remote = useSrc(src),
    url = local ?? remote;
  const [caption, write] = useState(""),
    [once, toggle] = useState(false),
    [high, setHigh] = useState(true);
  const [details, setDetails] = useState<Details>(),
    [problem, warn] = useState("");
  const { saving, commit, error } = useCommit();
  useEffect(() => {
    if (item.text) {
      setDetails({ size: 0 });
      return;
    }
    const controller = new AbortController();
    const signal = controller.signal;
    const timeout = window.setTimeout(() => {
      controller.abort();
      warn("This preview is unavailable. Choose another file.");
    }, 30000);
    if (url)
      inspect(item, url, signal)
        .then((info) => {
          if (!signal.aborted) setDetails(info);
        })
        .catch((e) => {
          if (!signal.aborted)
            warn(
              e instanceof Error && e.message
                ? e.message
                : "Couldn’t read this file. Choose another.",
            );
        })
        .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [url, item]);
  const photos = details?.photos;
  const processed =
    high && photos && photos.high !== photos.original
      ? photos.high.blob
      : undefined;
  const optimized = useLocalURL(processed);
  const dimensions = details?.width
    ? " · " + details.width + " × " + details.height
    : "";
  const info = details
    ? bytes(details.size) +
      dimensions +
      (details.duration ? " · " + clock(details.duration) : "")
    : "";
  function finish(addOnly = false) {
    if (!details || problem) return;
    commit(async () => {
      const payload = processed ?? file;
      const key = payload ? await saveBlob(payload) : src;
      return () => {
        if (importSticker && key)
          patch((d) => ({ stickers: [key, ...d.stickers] }));
        if (addOnly) {
          toast("Added to your stickers");
          finishMedia("stickers");
          return;
        }
        send({
          src: key,
          type,
          text: item.text ?? (once ? "" : caption.trim()),
          name:
            processed && name ? name.replace(/\.[^.]*$/, "") + ".jpg" : name,
          once: visual && once,
          quality: visual
            ? processed
              ? "High quality"
              : "Original"
            : undefined,
          duration: details.duration,
          reply: reply || undefined,
        });
        selectReply("");
        finishMedia("chat");
      };
    });
  }
  return (
    <section
      className="page media-page mc-preview"
      aria-label="Attachment preview"
    >
      <header className="bar">
        <IconButton label="Cancel" icon={X} onClick={back} />
        <h1 className="grow">Send {gif ? "GIF" : type}</h1>
        <span className="text-xs text-white/75 pr-3">Local demo</span>
      </header>
      <div className="flex flex-col grow min-h-0 overflow-y-auto">
        <div className="relative flex-1 min-h-32">
          <div className="absolute inset-0 flex items-center justify-center">
            {problem ? (
              <div className="px-6 text-center">
                <p role="alert">{problem}</p>
                <button className="mc-action mt-3" onClick={back}>
                  Choose another
                </button>
              </div>
            ) : !details ? (
              <p role="status">
                {type === "photo" ? "Preparing photo…" : "Checking file…"}
              </p>
            ) : item.text ? (
              <span className="text-8xl">{item.text}</span>
            ) : type === "photo" || type === "sticker" ? (
              <img
                className={
                  type === "photo"
                    ? "size-full object-contain"
                    : "size-48 max-h-full object-contain"
                }
                alt="Preview"
                src={optimized ?? url}
              />
            ) : type === "video" ? (
              <video className="size-full" controls playsInline src={url} />
            ) : type === "audio" ? (
              <audio className="max-w-[90%]" controls src={url} />
            ) : (
              <FileText
                size={74}
                strokeWidth={1.25}
                className="text-[#aaebc9]"
              />
            )}
          </div>
        </div>
        {details && (
          <div className="px-5 pt-3 shrink-0">
            {visual ? (
              <>
                {["High quality", "Original"].map((label, i) => {
                  const selected = high === (i === 0);
                  return (
                    <button
                      key={label}
                      onClick={() => setHigh(!i)}
                      aria-pressed={selected}
                      className="mc-quality"
                      disabled={saving}
                    >
                      {selected ? (
                        <CheckCircle2 className="text-[#aaebc9]" />
                      ) : (
                        <Circle />
                      )}
                      <span>
                        <span className="block font-semibold">{label}</span>
                        <span className="block text-[13px] text-white/80">
                          {photos
                            ? describe(i ? photos.original : photos.high)
                            : info}
                        </span>
                      </span>
                    </button>
                  );
                })}
                <p className="text-xs text-[#aaebc9] pt-1 pb-3">
                  {type === "video"
                    ? "Simulated quality · original video sent in both modes"
                    : high
                      ? photos?.note
                      : "Exact file · includes any embedded metadata"}
                </p>
                <button
                  aria-pressed={once}
                  aria-label="View once"
                  className="flex items-center gap-3 border-t border-white/20 min-h-13 w-full"
                  disabled={saving}
                  onClick={() => toggle(!once)}
                >
                  {once ? (
                    <CheckCircle2 className="text-[#aaebc9]" />
                  ) : (
                    <Circle />
                  )}
                  View once {once && <small>Demo only · no security</small>}
                </button>
              </>
            ) : (
              <div className="text-center pb-3">
                <p className="break-all max-h-24 overflow-auto">
                  {name ?? (gif ? "GIF" : "Sticker")}
                </p>
                {details.size > 0 && (
                  <p className="text-white/75 text-sm">{info}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-center p-2">
          {error}
        </p>
      )}
      {details && (
        <footer className="flex gap-2 px-3 pt-1 items-center bottomsafe">
          {saving ? (
            <span className="grow text-sm pl-3" role="status">
              Saving on this device…
            </span>
          ) : importSticker ? (
            <button className="mc-action grow" onClick={() => finish(true)}>
              <ImagePlus size={18} />
              Add to stickers
            </button>
          ) : type === "sticker" || once ? (
            <span className="grow pl-3 text-sm">
              {once ? "Caption hidden for view once" : "Send to chat"}
            </span>
          ) : (
            <Input
              className="mc-caption"
              aria-label="Caption"
              maxLength={2048}
              value={caption}
              onChange={(e) => write(e.target.value)}
              placeholder="Add a caption"
            />
          )}
          <IconButton
            label="Send attachment"
            disabled={saving}
            icon={Send}
            className="mc-send"
            onClick={() => finish()}
          />
        </footer>
      )}
    </section>
  );
}
