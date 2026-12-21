import { Level } from "./Level";
import { useFinishMedia } from "./navigation";
import { useEffect, useRef, useState } from "react";
import {
  LockKeyhole,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, IconButton } from "../common";
import { clock, saveBlob, useDuet } from "../model";
import { maxBytes, useCommit, useLocalURL } from "./local";
import sampleVideo from "./shore.webm";

type Stage =
  | "idle"
  | "pending"
  | "recording"
  | "paused"
  | "finishing"
  | "ready"
  | "sample";
function release(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function Record() {
  const finishMedia = useFinishMedia();
  const { view, send, back, reply, selectReply } = useDuet();
  const [round, setRound] = useState(!!view.value);
  const [stage, change] = useState<Stage>("idle");
  const [problem, warn] = useState("");
  const [seconds, tick] = useState(0);
  const [blob, result] = useState<Blob>();
  const preview = useRef<HTMLVideoElement>(null);
  const session = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const requesting = useRef(false);
  const elapsed = useRef(0);
  const started = useRef(0);
  const url = useLocalURL(blob);
  const { saving, error, commit } = useCommit();
  const sample = round ? sampleVideo : "/shore.mp3";
  const reviewing = stage === "sample" || stage === "ready";
  const active = stage === "recording" || stage === "paused";
  const paused = stage === "paused";

  function clear() {
    generation.current++;
    requesting.current = false;
    const r = session.current;
    session.current = null;
    if (r) {
      r.ondataavailable = null;
      r.onstop = null;
      r.onerror = null;
      if (r.state !== "inactive") r.stop();
    }
    release(stream.current);
    stream.current = null;
    if (preview.current) preview.current.srcObject = null;
  }
  function fail(message: string) {
    clear();
    result(undefined);
    warn(message);
    change("idle");
  }
  useEffect(() => {
    const leave = () => {
      if (requesting.current || stream.current || session.current)
        fail("Capture ended when the page closed.");
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      clear();
    };
  }, []);
  const timeNow = () =>
    elapsed.current +
    (started.current ? performance.now() - started.current : 0);
  function freeze() {
    elapsed.current = timeNow();
    started.current = 0;
    tick(Math.min(60, Math.floor(elapsed.current / 1000)));
  }
  function finish() {
    const r = session.current;
    if (!r || r.state === "inactive") return;
    freeze();
    change("finishing");
    r.stop();
    release(stream.current);
    stream.current = null;
    if (preview.current) preview.current.srcObject = null;
  }
  useEffect(() => {
    if (stage !== "recording") return;
    if (preview.current && stream.current)
      preview.current.srcObject = stream.current;
    const key = setInterval(() => {
      const value = timeNow();
      if (value >= 60000) finish();
      else tick(Math.floor(value / 1000));
    }, 200);
    return () => clearInterval(key);
  }, [stage]);
  async function start() {
    if (requesting.current || session.current || stage !== "idle") return;
    requesting.current = true;
    const current = ++generation.current;
    warn("");
    change("pending");
    elapsed.current = 0;
    started.current = 0;
    tick(0);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error();
      const s = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: round
          ? {
              facingMode: "user",
              width: { ideal: 640 },
              height: { ideal: 640 },
            }
          : false,
      });
      if (current !== generation.current) {
        release(s);
        return;
      }
      requesting.current = false;
      stream.current = s;
      if (preview.current) preview.current.srcObject = s;
      const r = new MediaRecorder(s);
      session.current = r;
      const chunks: Blob[] = [];
      let size = 0;
      r.ondataavailable = (e) => {
        if (!e.data.size) return;
        size += e.data.size;
        if (size > maxBytes) {
          fail("Over 45 MB. Try a shorter recording.");
          return;
        }
        chunks.push(e.data);
      };
      r.onerror = () =>
        fail("Recording interrupted. Try again or use the sample.");
      r.onstop = () => {
        if (current !== generation.current) return;
        freeze();
        clear();
        if (!chunks.length) {
          fail("Nothing recorded. Try again or use the sample.");
          return;
        }
        result(new Blob(chunks, { type: r.mimeType || chunks[0].type }));
        change("ready");
      };
      for (const track of s.getTracks())
        track.addEventListener(
          "ended",
          () => {
            if (session.current === r) finish();
          },
          { once: true },
        );
      r.start(1000);
      started.current = performance.now();
      change("recording");
    } catch {
      if (current === generation.current)
        fail(
          "Recording unavailable. Check site permissions or use the sample below.",
        );
    }
  }
  function pause() {
    const r = session.current;
    if (!r) return;
    try {
      if (r.state === "recording") {
        r.pause();
        freeze();
        change("paused");
      } else if (r.state === "paused") {
        r.resume();
        started.current = performance.now();
        change("recording");
      }
    } catch {
      fail("This browser couldn’t pause or resume. Try another recording.");
    }
  }
  function deliver() {
    if (stage === "ready" && !blob) return;
    commit(async () => {
      const src = blob ? await saveBlob(blob) : sample;
      return () => {
        send({
          type: round ? "round" : "audio",
          src,
          duration: blob
            ? Math.min(60, Math.max(1, Math.round(elapsed.current / 1000)))
            : round
              ? 4
              : 18,
          reply: reply || undefined,
        });
        selectReply("");
        finishMedia("chat");
      };
    });
  }
  function discard() {
    clear();
    back();
  }
  return (
    <Drawer title={round ? "Video message" : "Voice message"}>
      <div className="mc-record flex flex-col items-center gap-4 py-2 px-1">
        {problem && (
          <p className="text-center text-sm text-destructive" role="alert">
            {problem}
          </p>
        )}
        {round && stage !== "idle" && !reviewing && (
          <video
            ref={preview}
            className="mc-round"
            autoPlay
            playsInline
            muted
            aria-label="Live self-view"
          />
        )}
        {stage === "idle" ? (
          <>
            <div
              className="flex gap-1 bg-muted rounded-full w-full"
              role="group"
              aria-label="Message format"
            >
              {["Voice", "Circular video"].map((label, i) => (
                <button
                  key={label}
                  className="grow text-sm rounded-full font-medium min-h-12 aria-pressed:bg-outgoing aria-pressed:text-primary"
                  disabled={saving}
                  aria-pressed={round === (i === 1)}
                  onClick={() => {
                    warn("");
                    setRound(i === 1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-center text-sm text-muted-foreground px-2">
              Record up to one minute on this device. Only use test content.
            </p>
            <Button disabled={saving} className="w-full" onClick={start}>
              {round ? <Video /> : <Mic />}Start recording
            </Button>
            <div className="grid grid-cols-2 w-full gap-2">
              <button
                className="mc-sample"
                disabled={saving}
                onClick={() => {
                  warn("");
                  change("sample");
                }}
              >
                <Play size={16} />
                Try sample
              </button>
              <button className="mc-sample" disabled={saving} onClick={deliver}>
                {round ? "Send sample video" : "Send sample audio"}
              </button>
            </div>
          </>
        ) : stage === "pending" || stage === "finishing" ? (
          <>
            <p role="status">
              {stage === "pending"
                ? "Waiting for permission…"
                : "Preparing playback…"}
            </p>
            <Button variant="secondary" onClick={discard}>
              Cancel
            </Button>
          </>
        ) : active ? (
          <>
            <div
              className="flex gap-2 text-sm items-center text-primary"
              role="status"
            >
              <LockKeyhole size={16} />
              {paused ? "Paused" : "Recording hands-free"}
            </div>
            <div className="flex w-full gap-2 items-center">
              <div className="flex flex-1 min-w-0 items-center rounded-full bg-muted gap-1 px-1 py-1">
                <IconButton icon={Trash2} label="Discard" onClick={discard} />
                <Level
                  stream={stream.current}
                  paused={paused}
                  seconds={seconds}
                />
                <time className="text-sm tabular-nums px-1">
                  {clock(seconds)}
                </time>
                <IconButton
                  label={paused ? "Resume" : "Pause"}
                  icon={paused ? Play : Pause}
                  onClick={pause}
                />
              </div>
              <IconButton
                className="bg-primary text-primary-foreground"
                label="Finish"
                icon={Square}
                onClick={finish}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Tap stop to review before sending
            </p>
          </>
        ) : (
          <>
            <p className="text-sm text-primary">
              {stage === "sample"
                ? "Sample · Shore"
                : "Review recording · " + clock(Math.max(1, seconds))}
            </p>
            {round ? (
              <video
                className="mc-round"
                src={stage === "sample" ? sample : url}
                controls
                playsInline
                aria-label="Review video"
                onError={() => fail("Unable to play this video here.")}
              />
            ) : (
              <audio
                className="w-full"
                src={stage === "sample" ? sample : url}
                controls
                aria-label="Review audio"
                onError={() => fail("Unable to play this audio here.")}
              />
            )}
            <div className="flex w-full gap-3">
              <IconButton icon={Trash2} label="Discard" onClick={discard} />
              <Button className="grow" disabled={saving} onClick={deliver}>
                <Send />
                {stage === "sample"
                  ? round
                    ? "Send sample video"
                    : "Send sample audio"
                  : "Send recording"}
              </Button>
            </div>
          </>
        )}
        {saving && <p role="status">Saving on this device…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </Drawer>
  );
}
