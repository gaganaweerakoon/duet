import { useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { Face, IconButton, Page } from "../common";
import { clock, useDuet } from "../model";
import { tracks } from "./tracks";

export function MusicRoom() {
  const { view } = useDuet();
  const [selection, setSelection] = useState({
    index: view.value
      ? tracks.findIndex((track) => track.title === view.value)
      : 0,
    play: false,
  });
  const { index, play } = selection;
  return (
    <Page title="Listen together" bodyClass="experiences">
      <div className="us-listen">
        {index < 0 ? (
          <p role="alert">Track unavailable. Choose a local sample.</p>
        ) : (
          <Player
            key={index}
            index={index}
            resume={play}
            change={(offset) =>
              setSelection({
                index: (index + offset + tracks.length) % tracks.length,
                play,
              })
            }
            onPlayChange={(play) => setSelection({ index, play })}
          />
        )}
        <div
          className="us-tracks grid grid-cols-2 gap-2"
          role="group"
          aria-label="Local tracks"
        >
          {tracks.map(({ title, cover }, i) => (
            <button
              key={title}
              className="flex gap-2 px-2 rounded-2xl min-h-12 bg-card items-center font-medium text-sm aria-pressed:bg-outgoing"
              aria-pressed={index === i}
              onClick={() => setSelection({ index: i, play })}
            >
              <img
                src={cover}
                className="size-8 rounded-lg object-cover"
                alt=""
              />
              {title}
              {index === i && <Check size={16} className="text-primary" />}
            </button>
          ))}
        </div>
      </div>
    </Page>
  );
}

function Player({
  index,
  resume,
  change,
  onPlayChange,
}: {
  index: number;
  resume: boolean;
  change: (offset: number) => void;
  onPlayChange: (playing: boolean) => void;
}) {
  const { db, send, home, reply, selectReply } = useDuet();
  const { title, src, cover } = tracks[index];
  const audio = useRef<HTMLAudioElement>(null);
  const shared = useRef(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const [ended, setEnded] = useState(false);

  function play(el: HTMLAudioElement) {
    if (ended || el.ended) el.currentTime = 0;
    el.play().catch((err) => {
      if (err.name !== "AbortError" && audio.current === el) setError(true);
    });
  }

  // A track switch mounts a fresh audio element. Carry playback forward
  // only on that switch, leaving subsequent pauses under user control.
  useLayoutEffect(() => {
    const el = audio.current!;
    el.src = src;
    if (resume) play(el);
    return () => {
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, []);

  function share() {
    if (shared.current || !duration || error) return;
    shared.current = true;
    send({
      type: "song",
      text: title,
      name: title,
      src,
      duration,
      reply: reply || undefined,
    });
    if (reply) selectReply("");
    home();
  }

  return (
    <>
      <img src={cover} className="us-cover" alt={title + " album artwork"} />
      <div className="us-controls">
        <audio
          ref={audio}
          preload="metadata"
          onPlay={() => {
            onPlayChange(true);
            setEnded(false);
          }}
          onPause={() => onPlayChange(false)}
          onTimeUpdate={(e) => setElapsed(e.currentTarget.currentTime)}
          onEnded={() => {
            onPlayChange(false);
            setEnded(true);
          }}
          onLoadedMetadata={(e) => {
            const total = e.currentTarget.duration;
            if (Number.isFinite(total) && total > 0) setDuration(total);
            else setError(true);
          }}
          onError={() => {
            onPlayChange(false);
            setError(true);
          }}
        />
        <div className="flex items-center justify-between">
          <div>
            <h2>{title}</h2>
            <p className="caption">Local audio</p>
          </div>
          <IconButton
            label="Share track"
            icon={Send}
            className="text-primary"
            disabled={error || !duration}
            onClick={share}
          />
        </div>
        {error ? (
          <p role="alert" className="py-3 text-destructive text-sm">
            Audio unavailable. Retry or choose another track.
          </p>
        ) : (
          <>
            <input
              type="range"
              className="us-seek w-full h-12 accent-primary"
              style={{
                backgroundSize:
                  (duration ? (elapsed / duration) * 100 : 0) +
                  "% 4px, 100% 4px",
              }}
              aria-label="Song position"
              min={0}
              max={duration || 1}
              step="any"
              value={Math.min(elapsed, duration)}
              disabled={!duration}
              aria-valuetext={
                clock(elapsed) + " of " + clock(Math.ceil(duration))
              }
              onChange={(e) => {
                const time = +e.target.value;
                audio.current!.currentTime = time;
                setElapsed(time);
                setEnded(time >= duration);
              }}
            />
            <div className="flex justify-between caption tabular-nums -mt-2">
              <span aria-label="Elapsed time">{clock(elapsed)}</span>
              <span aria-label="Remaining time">
                −{clock(Math.max(0, Math.ceil(duration - elapsed)))}
              </span>
            </div>
          </>
        )}
        <div className="us-transport flex justify-center items-center gap-5">
          <IconButton
            label="Previous track"
            icon={SkipBack}
            onClick={() => change(-1)}
          />
          {error ? (
            <IconButton
              label="Retry playback"
              icon={RefreshCw}
              className="us-play"
              onClick={() => {
                setError(false);
                setElapsed(0);
                setDuration(0);
                setEnded(false);
                audio.current!.load();
                play(audio.current!);
              }}
            />
          ) : (
            <IconButton
              className="us-play"
              label={resume ? "Pause" : ended ? "Replay" : "Play"}
              icon={resume ? Pause : ended ? RotateCcw : Play}
              onClick={() => {
                const el = audio.current!;
                if (el.paused) play(el);
                else el.pause();
              }}
            />
          )}
          <IconButton
            label="Next track"
            icon={SkipForward}
            onClick={() => change(1)}
          />
        </div>
        <div className="us-presence flex justify-center items-center gap-2 text-sm text-muted-foreground">
          <Face className="size-7" />
          <span className="truncate">With {db.name}</span>
          <span className="shrink-0">· Simulated</span>
        </div>
      </div>
    </>
  );
}
