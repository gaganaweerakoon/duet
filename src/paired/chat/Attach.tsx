import { useState, useRef, useEffect } from "react";
import { Camera, Paperclip, Mic, Disc, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { imageFormat, sizePhoto, type Sizes } from "../../media-calls/photo";
import { previewable } from "../../live/features/media/raster";
import { bytes } from "../../media-calls/local";
import { fileLimit, inlineMime, share, type Draft } from "./files";
import { Player } from "./FileCard";
import type { Pair } from "./model";
type Recording = "voice" | "video";
type Selection = Draft & { photos?: Sizes };
async function prepare(file: File, signal: AbortSignal): Promise<Selection> {
  if (!file.size || file.size > fileLimit) throw Error();
  const format = await imageFormat(file);
  const mime = "image/" + format;
  if (format && (await previewable(file, mime))) {
    const blob = file.type === mime ? file : file.slice(0, file.size, mime);
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      signal.throwIfAborted();
      const photos = await sizePhoto(img, blob, signal);
      return { file: blob, name: file.name, kind: "photo", photos };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const kind = !inlineMime.test(file.type)
    ? "document"
    : file.type.startsWith("video/")
      ? "video"
      : file.type.startsWith("audio/")
        ? "audio"
        : "document";
  return { kind, name: file.name, file };
}
export function Attach({
  pair,
  reply,
  done,
  gallery,
  inCall,
}: {
  pair: Pair;
  reply: string;
  done: () => void;
  gallery: () => void;
  inCall: boolean;
}) {
  const [draft, pick] = useState<Selection>(),
    [high, quality] = useState(false);
  const [busy, work] = useState(""),
    [error, fail] = useState(""),
    [record, start] = useState<Recording>();
  const input = useRef<HTMLInputElement>(null);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  function cancel() {
    task.current?.abort();
    task.current = null;
    work("");
    fail("");
  }
  function choose(camera: boolean) {
    const el = input.current!;
    el.value = "";
    el.accept = camera ? "image/*" : "*/*";
    if (camera) el.setAttribute("capture", "environment");
    else el.removeAttribute("capture");
    el.click();
  }
  async function handle(file?: File) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    work(file ? "Preparing…" : "Uploading…");
    fail("");
    try {
      if (file) {
        const selection = await prepare(file, controller.signal);
        if (!controller.signal.aborted) {
          pick(selection);
          quality(false);
        }
      } else if (selected) {
        await share(pair, selected, controller.signal, reply, () =>
          work("Sending…"),
        );
        if (!controller.signal.aborted) done();
      }
    } catch {
      if (!controller.signal.aborted)
        fail(
          file
            ? "Choose a readable, nonempty file up to 16 MiB."
            : "Couldn’t share the file. Check network and pair storage, then retry.",
        );
    } finally {
      if (task.current === controller) {
        task.current = null;
        work("");
      }
    }
  }
  const compressed =
    high && draft?.photos && draft.file !== draft.photos.high.blob;
  const selected =
    compressed && draft?.photos
      ? {
          ...draft,
          file: draft.photos.high.blob,
          name: draft.name.replace(/\.[^.]*$/, "") + ".jpg",
          lossy: true,
        }
      : draft;
  if (record)
    return (
      <Capture
        mode={record}
        discard={() => start(undefined)}
        capture={(f) => {
          start(undefined);
          pick(f);
          quality(false);
        }}
      />
    );
  return (
    <>
      <input
        type="file"
        ref={input}
        aria-label="Attachment file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handle(file);
        }}
      />
      {selected ? (
        <>
          <b>
            {selected.name} · {bytes(selected.file.size)}
          </b>
          <Player {...selected} key={String(high)} download={false} />
          {selected.photos && (
            <>
              <div className="dc-flex gap-2">
                {["Original", "High"].map((label, i) => (
                  <Button
                    key={label}
                    disabled={!!busy}
                    className="flex-1"
                    variant={high === !!i ? "default" : "secondary"}
                    aria-pressed={high === !!i}
                    onClick={() => quality(!!i)}
                  >
                    {label} ·{" "}
                    {bytes(
                      i
                        ? selected.photos!.high.blob.size
                        : selected.photos!.original.blob.size,
                    )}
                  </Button>
                ))}
              </div>
              <p className="dc-hint">
                {high
                  ? selected.photos.note
                  : "Original preserves the file and any embedded metadata."}
              </p>
            </>
          )}
          <p className="dc-hint">
            Uploads to your pair’s storage. Documents and files over 1 MiB
            require acceptance before download.
          </p>
          {!busy && (
            <>
              <Button disabled={!pair.connected} onClick={() => void handle()}>
                Send attachment
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  pick(undefined);
                  fail("");
                }}
              >
                Discard
              </Button>
            </>
          )}
        </>
      ) : (
        !busy && (
          <>
            <Button onClick={() => choose(false)}>
              <Paperclip />
              Choose file
            </Button>
            <Button
              variant="secondary"
              disabled={inCall}
              onClick={() => choose(true)}
            >
              <Camera />
              Camera
            </Button>
            <Button
              variant="secondary"
              disabled={inCall}
              onClick={() => start("voice")}
            >
              <Mic />
              Record voice
            </Button>
            <Button
              variant="secondary"
              disabled={inCall}
              onClick={() => start("video")}
            >
              <Disc />
              Circular video
            </Button>
            <Button variant="outline" onClick={gallery}>
              <Images />
              Shared gallery
            </Button>
            <p className="dc-hint">
              Photos, video, audio and documents · Up to 16 MiB each.{" "}
              {inCall && "End the call to use the camera or microphone."}
            </p>
          </>
        )
      )}
      {busy && (
        <>
          <p role="status">{busy}</p>
          {busy !== "Sending…" && (
            <Button variant="outline" onClick={cancel}>
              Cancel
            </Button>
          )}
        </>
      )}
      {!pair.connected && (
        <p className="dc-hint">Reconnect to send attachments.</p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function Capture({
  mode,
  capture,
  discard,
}: {
  mode: Recording;
  capture: (f: Draft) => void;
  discard: () => void;
}) {
  const video = mode === "video";
  const player = useRef<HTMLVideoElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [phase, set] = useState("Waiting for permission…"),
    [seconds, tick] = useState(0);
  useEffect(() => {
    let closed = false;
    let stream: MediaStream | undefined;
    const abort = new AbortController();
    let timer = 0;
    function release() {
      abort.abort();
      clearInterval(timer);
      const r = recorder.current;
      recorder.current = null;
      if (r) {
        r.onstop = r.ondataavailable = r.onerror = null;
        if (r.state !== "inactive") r.stop();
      }
      stream?.getTracks().forEach((t) => t.stop());
      if (player.current) player.current.srcObject = null;
    }
    function fail() {
      release();
      if (!closed)
        set("Recording unavailable. Check permissions or choose a file.");
    }
    async function run() {
      if (!window.MediaRecorder) throw Error();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: video
          ? {
              facingMode: "user",
              aspectRatio: { ideal: 1 },
              width: { ideal: 480 },
              height: { ideal: 480 },
            }
          : false,
      });
      if (closed || abort.signal.aborted) {
        release();
        return;
      }
      if (
        !stream.getAudioTracks().length ||
        (video && !stream.getVideoTracks().length)
      )
        throw Error();
      if (player.current) player.current.srcObject = stream;
      const r = new MediaRecorder(
        stream,
        video ? { videoBitsPerSecond: 1100000 } : undefined,
      );
      recorder.current = r;
      const chunks: Blob[] = [];
      let size = 0;
      r.ondataavailable = (e) => {
        size += e.data.size;
        if (size > fileLimit) {
          release();
          set("Recording exceeded 16 MiB. Try a shorter clip.");
          return;
        }
        if (e.data.size) chunks.push(e.data);
      };
      r.onerror = fail;
      r.onstop = () => {
        if (closed) return;
        const type = (r.mimeType || chunks[0]?.type || "").split(";")[0];
        release();
        if (!size || !inlineMime.test(type)) return fail();
        const ext = type.endsWith("mp4")
          ? video
            ? "mp4"
            : "m4a"
          : type.split("/")[1];
        capture({
          name: (video ? "Video message." : "Voice message.") + ext,
          file: new Blob(chunks, { type }),
          kind: mode,
          circle: video,
        });
      };
      stream.getTracks().forEach((t) =>
        t.addEventListener("ended", fail, {
          signal: abort.signal,
          once: true,
        }),
      );
      r.start(500);
      const start = performance.now();
      set("");
      timer = window.setInterval(() => {
        const s = Math.floor((performance.now() - start) / 1000);
        tick(s);
        if (s >= 60) stop();
      }, 250);
    }
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!document.hidden) return;
        if (recorder.current) stop();
        else fail();
      },
      { signal: abort.signal },
    );
    void run().catch(fail);
    return () => {
      closed = true;
      release();
    };
  }, []);
  function stop() {
    const r = recorder.current;
    if (r?.state === "recording") {
      set("Preparing preview…");
      r.stop();
      r.stream.getTracks().forEach((t) => t.stop());
    }
  }
  return (
    <>
      {video && (
        <video
          className="dc-circle"
          aria-label="Recording preview"
          ref={player}
          autoPlay
          muted
          playsInline
        />
      )}
      <p role="status">{phase || "Recording · " + seconds + " / 60 s"}</p>
      {!phase && <Button onClick={stop}>Stop recording</Button>}
      <Button variant="secondary" onClick={discard}>
        Discard
      </Button>
    </>
  );
}
