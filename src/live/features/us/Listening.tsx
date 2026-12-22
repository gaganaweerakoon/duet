import { useLayoutEffect, useRef, useState } from "react";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { clock } from "../../../model";
import { tracks } from "../../../experiences/tracks";
import { IconButton } from "../../../common";
import { Button } from "@/components/ui/button";
import type { Session } from "./session";

export function Listening({ session: s }: { session: Session }) {
  const music = s.data.music;
  const index = tracks.findIndex((t) => t.title === music.track);
  const track = tracks[index];
  const audio = useRef<HTMLAudioElement>(null);
  const joined = useRef(false);
  const ticket = useRef(0);
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");
  const [duration, setDuration] = useState(0);
  const [elapsed, setElapsed] = useState(s.position);
  const [starting, setStarting] = useState(false);
  function publish(playing: boolean, seconds: number, id = s.data.music.track) {
    return s.act({ kind: "music", value: { playing, seconds, track: id } });
  }
  function failed() {
    joined.current = false;
    setActive(false);
    setStarting(false);
    setError(
      "Playback unavailable. Check audio permissions or try another sample.",
    );
  }

  // Only a local Play or Join gesture can opt this device in. A failed
  // play promise never publishes a successful start to the other device.
  async function start(gesture: boolean) {
    const el = audio.current;
    if (!el || (!gesture && !joined.current)) return;
    const request = ++ticket.current;
    const before = s.data.music;
    setError("");
    setStarting(true);
    if (el.error) el.load();
    try {
      const target = s.position;
      el.currentTime = target >= el.duration - 0.05 ? 0 : target;
      await el.play();
      if (request !== ticket.current || !s.ready || el !== audio.current)
        return;
      if (el.paused) return failed();
      if (!before.playing && !publish(true, el.currentTime)) {
        el.pause();
        setStarting(false);
        return;
      }
      joined.current = true;
      setActive(true);
      setStarting(false);
    } catch {
      if (request === ticket.current && el === audio.current) failed();
    }
  }
  function pause() {
    const el = audio.current!;
    if (publish(false, el.currentTime)) el.pause();
  }

  useLayoutEffect(() => {
    const el = audio.current!;
    const interval = setInterval(() => {
      const state = s.data.music;
      if (!state.playing) return;
      if (!el.paused && joined.current && state.side === s.side)
        s.pulse(el.currentTime);
      else if (
        !el.paused &&
        joined.current &&
        Number.isFinite(el.duration) &&
        Math.abs(el.currentTime - s.position) > 0.35
      )
        el.currentTime = Math.min(s.position, el.duration);
      if (el.paused) setElapsed(s.position);
    }, 500);
    return () => {
      clearInterval(interval);
      ticket.current++;
      const state = s.data.music;
      if (s.ready && state.playing && state.side === s.side)
        publish(false, el.currentTime);
      joined.current = false;
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [s]);

  useLayoutEffect(() => {
    const el = audio.current!;
    ticket.current++;
    setStarting(false);
    if (el.getAttribute("src") !== track.src) {
      el.src = track.src;
      setDuration(0);
      setError("");
    }
    setElapsed(s.position);
    if (!music.playing) {
      el.pause();
      setActive(false);
    }
    if (Number.isFinite(el.duration))
      el.currentTime = Math.min(s.position, el.duration);
    if (music.playing && joined.current && el.paused) void start(false);
  }, [music.id, s, track.src]);

  function select(next: number) {
    publish(false, 0, tracks[(next + tracks.length) % tracks.length].title);
  }
  return (
    <>
      <audio
        ref={audio}
        preload="metadata"
        aria-label="Activity audio"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (!Number.isFinite(el.duration) || el.duration <= 0)
            return failed();
          setDuration(el.duration);
          if (!el.paused || !s.data.music.playing)
            el.currentTime = Math.min(s.position, el.duration);
        }}
        onTimeUpdate={(e) => {
          if (!e.currentTarget.paused) setElapsed(e.currentTarget.currentTime);
        }}
        onPause={() => setActive(false)}
        onEnded={() => {
          setActive(false);
          if (s.data.music.side === s.side && s.data.music.playing)
            publish(false, 0);
        }}
        onError={failed}
      />
      <img
        className="us-cover justify-self-center max-w-[min(260px,30dvh)]"
        alt={track.title + " album artwork"}
        src={track.cover}
      />
      <div>
        <h2>{track.title}</h2>
        <p role="status" className="caption">
          {active
            ? "Playing here"
            : music.playing
              ? "Session playing · Join to hear it"
              : "Session paused"}
        </p>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <input
          type="range"
          aria-label="Song position"
          className="w-full h-12 accent-primary"
          min={0}
          max={duration || 1}
          step="0.1"
          disabled={!duration}
          value={Math.min(duration, elapsed)}
          onChange={(e) =>
            publish(music.playing, Math.min(duration, Number(e.target.value)))
          }
        />
        <div className="flex justify-between caption">
          <span>{clock(elapsed)}</span>
          <span>{clock(duration)}</span>
        </div>
      </div>
      <div className="flex justify-center items-center gap-3">
        <IconButton
          label="Previous track"
          icon={SkipBack}
          onClick={() => select(index - 1)}
        />
        <Button
          disabled={starting}
          onClick={() => (active ? pause() : void start(true))}
        >
          {active ? <Pause /> : <Play />}
          {starting
            ? "Starting…"
            : active
              ? "Pause"
              : music.playing
                ? "Join playback"
                : "Play"}
        </Button>
        <IconButton
          label="Next track"
          icon={SkipForward}
          onClick={() => select(index + 1)}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {tracks.map((t, i) => (
          <Button
            key={t.title}
            aria-pressed={index === i}
            variant={index === i ? "secondary" : "outline"}
            onClick={() => select(i)}
          >
            {t.title}
          </Button>
        ))}
      </div>
      <p className="caption">
        Both devices use local samples. Switching tracks pauses the session.
        Timing can vary with the connection.
      </p>
    </>
  );
}
