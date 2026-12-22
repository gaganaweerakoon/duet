import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clock } from "../../../model";
import { LIMIT } from "./wire";

type Take = {
  stream: MediaStream;
  recorder: MediaRecorder;
  events: AbortController;
};
function release(stream: MediaStream) {
  stream.getTracks().forEach((t) => t.stop());
}

export function Voice({
  capture,
  recording,
}: {
  capture: (f: File) => void;
  recording: (busy: boolean) => void;
}) {
  const [phase, change] = useState<
    "idle" | "asking" | "recording" | "finishing"
  >("idle");
  const [error, setError] = useState("");
  const take = useRef<Take | null>(null);
  const sequence = useRef(0);
  const pending = useRef(false);
  const [elapsed, tick] = useState(0);
  const timer = useRef(0);

  function cleanup() {
    ++sequence.current;
    pending.current = false;
    clearInterval(timer.current);
    const active = take.current;
    take.current = null;
    if (active) {
      active.events.abort();
      const r = active.recorder;
      r.onstop = r.onerror = r.ondataavailable = null;
      release(active.stream);
      if (r.state !== "inactive") r.stop();
    }
  }
  useEffect(
    () => () => {
      cleanup();
      recording(false);
    },
    [],
  );
  function reset(message = "") {
    cleanup();
    recording(false);
    change("idle");
    setError(message);
  }
  function finish() {
    const active = take.current;
    if (!active || active.recorder.state === "inactive") return;
    change("finishing");
    clearInterval(timer.current);
    active.recorder.stop();
    release(active.stream);
  }
  async function start() {
    if (pending.current) return;
    pending.current = true;
    const ticket = ++sequence.current;
    setError("");
    recording(true);
    change("asking");
    tick(0);
    let stream: MediaStream | undefined;
    try {
      if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia)
        throw Error();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      if (ticket !== sequence.current) {
        release(stream);
        return;
      }
      const recorder = new MediaRecorder(stream);
      const events = new AbortController();
      take.current = { stream, recorder, events };
      const parts: Blob[] = [];
      let size = 0;
      recorder.ondataavailable = (e) => {
        size += e.data.size;
        if (size > LIMIT) {
          reset("Recording exceeds 16 MiB. Try a shorter take.");
          return;
        }
        if (e.data.size) parts.push(e.data);
      };
      recorder.onerror = () =>
        reset("Recording interrupted. Try again or choose audio.");
      recorder.onstop = () => {
        if (ticket !== sequence.current) return;
        const mime = (recorder.mimeType || parts[0]?.type || "").split(";")[0];
        if (!size || !mime.startsWith("audio/")) {
          reset("No playable recording. Try again.");
          return;
        }
        const extension =
          mime === "audio/mp4" ? "m4a" : mime === "audio/ogg" ? "ogg" : "webm";
        reset();
        capture(new File(parts, "Voice message." + extension, { type: mime }));
      };
      stream.getTracks().forEach((t) =>
        t.addEventListener(
          "ended",
          () => {
            if (ticket === sequence.current) finish();
          },
          { once: true, signal: events.signal },
        ),
      );
      recorder.start(500);
      const started = performance.now();
      timer.current = window.setInterval(() => {
        const seconds = Math.floor((performance.now() - started) / 1000);
        tick(seconds);
        if (seconds >= 60) finish();
      }, 250);
      change("recording");
    } catch {
      if (stream) release(stream);
      if (ticket === sequence.current)
        reset(
          "Microphone unavailable. Check permissions or choose an audio file.",
        );
    }
  }
  return (
    <>
      {phase === "idle" ? (
        <Button variant="secondary" onClick={start}>
          <Mic />
          Record voice
        </Button>
      ) : (
        <div className="grid gap-2">
          <p role="status" className="caption">
            {phase === "asking"
              ? "Waiting for microphone permission…"
              : phase === "finishing"
                ? "Preparing recording…"
                : clock(elapsed) + " / 1:00"}
          </p>
          <div className="flex flex-wrap gap-2">
            {phase === "recording" && (
              <Button onClick={finish}>
                <Square />
                Stop recording
              </Button>
            )}
            <Button variant="secondary" onClick={() => reset()}>
              Discard
            </Button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
