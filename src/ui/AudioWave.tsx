import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { clock } from "../model";
import { Button } from "@/components/ui/button";

// Decorative bars, independent of the user's recording. Playback progress
// and the accessible range always come from the media element.
const bars = [
  7, 15, 24, 18, 12, 20, 8, 10, 6, 14, 9, 7, 12, 9, 18, 24, 27, 21, 10, 16, 23,
  12, 8, 21, 15, 9, 6, 14, 17, 13, 7, 12, 19, 25, 29, 20, 11, 8,
];

export function AudioWave({
  src,
  duration,
}: {
  src: string;
  duration: number;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, seek] = useState(0);
  const [total, setTotal] = useState(
    Number.isFinite(duration) && duration > 0 ? duration : 0,
  );
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const unavailable = !src || failed;
  useEffect(() => {
    const player = audio.current;
    return () => player?.pause();
  }, []);

  async function toggle() {
    const player = audio.current;
    if (!player || unavailable) return;
    if (!player.paused) {
      player.pause();
      setPlaying(false);
      return;
    }
    document.querySelectorAll("audio").forEach((other) => {
      if (other !== player) other.pause();
    });
    try {
      // paused changes synchronously. Waiting for the queued play event
      // leaves an already active track labeled "Play" during a quick switch.
      const started = player.play();
      setPlaying(!player.paused);
      await started;
    } catch (error) {
      setPlaying(!player.paused);
      // Switching tracks can interrupt a pending play promise.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setFailed(true);
    }
  }

  return (
    <div className="wave">
      <audio
        ref={audio}
        preload="metadata"
        src={src || undefined}
        onLoadedMetadata={() => setReady(true)}
        onDurationChange={(event) => {
          const length = event.currentTarget.duration;
          if (Number.isFinite(length) && length > 0) setTotal(length);
        }}
        onTimeUpdate={(event) =>
          seek(event.currentTarget.ended ? 0 : event.currentTarget.currentTime)
        }
        onPlay={(event) => setPlaying(!event.currentTarget.paused)}
        onPause={(event) => setPlaying(!event.currentTarget.paused)}
        onEnded={() => {
          setPlaying(false);
          seek(0);
        }}
        onError={() => {
          setPlaying(false);
          setFailed(true);
        }}
      />
      <Button
        type="button"
        size="icon"
        className="tap wave-button"
        aria-label={playing ? "Pause audio" : "Play audio"}
        disabled={unavailable}
        onClick={toggle}
      >
        {playing ? <Pause /> : <Play />}
      </Button>
      <div className="grow min-w-0">
        <div
          className="wave-range"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {bars.map((height, i) => (
            <span
              key={i}
              style={{
                height,
                opacity:
                  unavailable ||
                  (position > 0 && (i / bars.length) * total > position)
                    ? 0.35
                    : 1,
              }}
            />
          ))}
          <input
            type="range"
            className="absolute inset-0 w-full opacity-0 cursor-pointer"
            aria-label="Seek audio"
            aria-valuetext={clock(position) + " of " + clock(total)}
            disabled={unavailable || !ready || !total}
            min="0"
            max={total}
            step=".1"
            value={Math.min(total, position)}
            onChange={(event) => {
              const next = event.currentTarget.valueAsNumber;
              if (audio.current) {
                audio.current.currentTime = next;
                seek(next);
              }
            }}
          />
        </div>
        <div className="wave-time">
          {unavailable ? "Unavailable" : clock(position || total)}
        </div>
      </div>
    </div>
  );
}
