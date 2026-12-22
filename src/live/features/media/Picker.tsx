import { previewable } from "./raster";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Paperclip, Sticker } from "lucide-react";
import { imageFormat, sizePhoto, type Sizes } from "../../../media-calls/photo";
import { bytes, useLocalURL } from "../../../media-calls/local";
import type { Exchange } from "./exchange";
import { digest, LIMIT, safeName, type Content, type Kind } from "./wire";
import { Voice } from "./Voice";

type Draft = { file: File; kind: Kind; photos?: Sizes };
async function prepare(
  file: File,
  choice: "file" | "sticker" | "voice",
  signal: AbortSignal,
): Promise<Draft> {
  if (!file.size || file.size > LIMIT)
    throw Error("Choose a nonempty file up to 16 MiB.");
  if (choice === "voice") return { file, kind: "voice" };
  const format = await imageFormat(file);
  signal.throwIfAborted();
  if (choice === "sticker" && (!format || format === "jpeg"))
    throw Error("Choose a PNG, GIF or WebP sticker.");
  if (format) {
    const mime = "image/" + format;
    if (!(await previewable(file, mime))) {
      if (choice === "sticker")
        throw Error("Choose a smaller, supported sticker.");
      return { file, kind: "document" };
    }
    signal.throwIfAborted();
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode().catch(() => {
        throw Error("Couldn’t decode this image. Choose another file.");
      });
      signal.throwIfAborted();
      if (image.naturalHeight * image.naturalWidth > 48_000_000)
        throw Error("Choose an image up to 48 megapixels.");
      const typed =
        file.type === "image/" + format
          ? file
          : new File([file], file.name, { type: "image/" + format });
      return choice === "sticker"
        ? { file: typed, kind: "sticker" }
        : {
            file: typed,
            kind: "photo",
            photos: await sizePhoto(image, typed, signal),
          };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const kind = file.type.startsWith("audio/")
    ? "audio"
    : file.type.startsWith("video/")
      ? "video"
      : "document";
  return { file, kind };
}
export function PreviewFile({
  content,
  file,
  download = false,
}: {
  content: Content;
  file: Blob;
  download?: boolean;
}) {
  const url = useLocalURL(file);
  const [failed, fail] = useState(false);
  if (!url) return <p role="status">Opening…</p>;
  const { kind, mime } = content;
  const playable =
    /^(audio\/(webm|ogg|mpeg|wav|mp4|aac|flac|x-wav)|video\/(webm|mp4|ogg|quicktime))$/.test(
      mime,
    );
  return (
    <>
      {failed ||
      (download &&
        kind !== "document" &&
        file.type === "application/octet-stream") ? (
        <p className="caption">Preview unavailable in this browser.</p>
      ) : kind === "photo" || kind === "sticker" ? (
        <img
          className="max-h-44 w-full object-contain"
          alt="File preview"
          src={url}
          onError={() => fail(true)}
        />
      ) : playable && kind === "video" ? (
        <video
          className="max-h-44 w-full"
          src={url}
          playsInline
          preload="metadata"
          controls
          aria-label="Video preview"
          onError={() => fail(true)}
        />
      ) : playable && (kind === "audio" || kind === "voice") ? (
        <audio
          className="w-full"
          src={url}
          controls
          aria-label="Audio preview"
          onError={() => fail(true)}
        />
      ) : null}
      {download && (
        <a
          className="text-primary font-semibold min-h-12 grid items-center"
          href={url}
          download={content.name}
        >
          Download file
        </a>
      )}
    </>
  );
}
export function Details({ content }: { content: Content }) {
  return (
    <div className="min-w-0">
      <b className="block break-all" dir="auto">
        {content.name}
      </b>
      <p className="caption break-all">
        {content.kind} · {content.mime} · {content.size} bytes
      </p>
    </div>
  );
}
export function Picker({
  exchange,
  inCall,
}: {
  exchange: Exchange;
  inCall: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [recording, record] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [high, setHigh] = useState(false);
  const [busy, progress] = useState("");
  const [error, fail] = useState("");
  const pending = useRef<AbortController | null>(null);
  const mode = useRef<"file" | "sticker">("file");
  useEffect(() => () => pending.current?.abort(), []);
  function select(type: "file" | "sticker") {
    const el = input.current!;
    el.value = "";
    el.accept = type === "file" ? "*/*" : "image/png,image/gif,image/webp";
    mode.current = type;
    el.click();
  }
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    progress("");
    setDraft(undefined);
    setHigh(false);
    fail("");
  }
  async function choose(file: File, choice: "file" | "sticker" | "voice") {
    cancel();
    const controller = new AbortController();
    pending.current = controller;
    progress("Preparing file…");
    try {
      const result = await prepare(file, choice, controller.signal);
      if (!controller.signal.aborted) setDraft(result);
    } catch (e) {
      if (!controller.signal.aborted)
        fail(e instanceof Error ? e.message : "Couldn’t open file.");
    } finally {
      if (!controller.signal.aborted) {
        progress("");
        pending.current = null;
      }
    }
  }
  if (!draft)
    return (
      <div className="grid gap-2">
        <input
          type="file"
          ref={input}
          aria-label="Live file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void choose(f, mode.current);
          }}
        />
        {busy ? (
          <>
            <p role="status">{busy}</p>
            <Button variant="secondary" onClick={cancel}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            {!recording && (
              <>
                <p className="caption">
                  Photos, video, audio and documents · Up to 16 MiB
                </p>
                <Button onClick={() => select("file")}>
                  <Paperclip />
                  Choose file
                </Button>
                <Button variant="secondary" onClick={() => select("sticker")}>
                  <Sticker />
                  Choose sticker
                </Button>
              </>
            )}
            {inCall ? (
              <p className="caption">
                End the call to record a voice clip. File transfers slow down
                during calls.
              </p>
            ) : (
              <Voice
                recording={record}
                capture={(file) => void choose(file, "voice")}
              />
            )}
          </>
        )}
        {error && (
          <p role="alert" className="break-words">
            {error}
          </p>
        )}
      </div>
    );
  const { photos, file, kind } = draft;
  const selected = high && photos ? photos.high.blob : file;
  const changed = selected !== file;
  const content: Content = {
    kind,
    size: selected.size,
    name: safeName(
      changed ? file.name.replace(/\.[^.]*$/, "") + ".jpg" : file.name,
    ),
    mime:
      selected.type.toLowerCase().split(";")[0] || "application/octet-stream",
  };
  async function offer() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    progress("Checking bytes…");
    fail("");
    try {
      const data = await selected.arrayBuffer();
      controller.signal.throwIfAborted();
      const hash = await digest(data);
      if (
        !controller.signal.aborted &&
        !exchange.offer({ ...content, hash }, data)
      )
        throw Error();
    } catch {
      if (!controller.signal.aborted)
        fail("Couldn’t prepare an offer. Check your connection and file.");
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        progress("");
      }
    }
  }
  return (
    <div className="grid gap-3">
      <Details content={content} />
      {kind === "document" && (
        <p className="caption">
          Download only. Open files only from someone you trust.
        </p>
      )}
      <PreviewFile key={String(high)} content={content} file={selected} />
      {photos && (
        <>
          <div className="flex flex-wrap gap-2">
            {["Original", "High"].map((name, i) => (
              <button
                key={name}
                disabled={!!busy}
                aria-pressed={high === !!i}
                className="rounded-xl px-3 min-h-12 flex-1 bg-muted aria-pressed:bg-outgoing aria-pressed:text-primary text-sm"
                onClick={() => setHigh(!!i)}
              >
                {name}
                <span className="block text-xs">
                  {bytes(i ? photos.high.blob.size : photos.original.blob.size)}
                </span>
              </button>
            ))}
          </div>
          <p className="caption">
            {high ? photos.note : "Original includes any embedded metadata."}
          </p>
        </>
      )}
      <p className="caption">
        Only file details and a checksum are shared until accepted.
      </p>
      {error && <p role="alert">{error}</p>}
      <Button onClick={offer} disabled={!!busy}>
        {busy || "Offer file"}
      </Button>
      <Button variant="secondary" onClick={cancel}>
        Cancel
      </Button>
    </div>
  );
}
