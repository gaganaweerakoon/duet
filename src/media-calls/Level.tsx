import { useEffect, useRef } from "react";

// Read the local signal only while recording. Never connect it to speakers.
export function Level({
  stream,
  paused,
  seconds,
}: {
  stream: MediaStream | null;
  paused: boolean;
  seconds: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const peaks = useRef<number[]>([]);
  const progress = (
    <progress
      className="w-full min-w-0 h-2 accent-primary"
      max={60}
      value={seconds}
      aria-label="Seconds recorded"
    />
  );
  useEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext("2d");
    if (
      !stream ||
      !ctx ||
      !el ||
      paused ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.AudioContext
    )
      return;
    let audio: AudioContext;
    try {
      audio = new AudioContext();
    } catch {
      return;
    }
    let interval: number | undefined;
    try {
      const source = audio.createMediaStreamSource(stream);
      const analyser = audio.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const bars = peaks.current;
      interval = window.setInterval(() => {
        if (audio.state !== "running") return;
        analyser.getByteTimeDomainData(samples);
        let peak = 0;
        for (const n of samples) peak = Math.max(peak, Math.abs(n - 128));
        bars.push(Math.min(52, 4 + peak * 1.5));
        if (bars.length > 30) bars.shift();
        el.hidden = false;
        ctx.clearRect(0, 0, 240, 60);
        ctx.fillStyle = getComputedStyle(el).color;
        for (let i = 0; i < 30; i++) {
          const h = bars[i] ?? 4;
          ctx.fillRect(i * 8 + 1, 30 - h / 2, 4, h);
        }
      }, 90);
    } catch {
      // Keep the elapsed progress bar on browsers without Web Audio input.
    }
    return () => {
      clearInterval(interval);
      void audio.close().catch(() => {});
    };
  }, [stream, paused]);
  return (
    <div className="flex items-center min-w-0 grow">
      <canvas
        hidden
        className="w-full min-w-0 h-7 text-primary"
        ref={canvas}
        width={240}
        height={60}
        aria-hidden="true"
      />
      {progress}
    </div>
  );
}
