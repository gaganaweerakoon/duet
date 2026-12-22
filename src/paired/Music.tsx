import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Disc3,
  Pause,
  Play,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Delivery } from "./together/ui";
import type { Pair } from "./together/events";
import { selection, type Song, type Phase } from "./together/music";
import { parseSong } from "./together/youtube";
import { usePlayer } from "./together/usePlayer";
import "./together/music.css";

type Props = {
  pair: Pair;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};
export function Music(props: Props) {
  const { pair } = props;
  return pair.status === "paired" && !pair.unpairPending ? (
    <Controller key={pair.pairId} {...props} />
  ) : null;
}
function Controller({ pair, open, onOpenChange }: Props) {
  const [draft, write] = useState("");
  const [error, fail] = useState("");
  const [busy, saving] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const song = selection(pair.events);
  const pending = pair.events.some(
    (e) => e.kind === "musicState" && e.own && e.pending,
  );
  const failed = pair.events.some(
    (e) => e.kind === "musicState" && e.own && e.failed,
  );
  // Switching between the strip and the expanded view must not reparent the iframe.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    const opener = document.activeElement;
    const siblings = Array.from(el.parentElement!.children).filter(
      (x): x is HTMLElement => x !== el && x instanceof HTMLElement && !x.inert,
    );
    siblings.forEach((x) => (x.inert = true));
    el.focus({ preventScroll: true });
    return () => {
      siblings.forEach((x) => (x.inert = false));
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, [open]);
  useEffect(() => {
    if (!open) {
      write("");
      fail("");
    }
  }, [open]);
  if (!open && !song && !pending && !failed) return null;
  async function change(data: Record<string, unknown>) {
    if (!pair.connected || busy || pending) return;
    saving(true);
    fail("");
    try {
      await pair.send("musicState", { v: 1, ...data });
      write("");
    } catch {
      fail("Couldn’t save this change. Check the connection and retry.");
    } finally {
      saving(false);
    }
  }
  const disabled = !pair.connected || busy || pending;
  const toggle = () => onOpenChange(!open);
  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="duet-player bg-card"
      data-listen=""
      data-expanded={open}
      aria-label="Listen together"
      role={open ? "dialog" : "region"}
      aria-modal={open || undefined}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          toggle();
        }
      }}
    >
      {song ? (
        <Track
          key={song.key}
          pair={pair}
          open={open}
          song={song}
          toggle={toggle}
          stop={() => void change({ op: "stop", track: song.key })}
          disabled={disabled}
        />
      ) : (
        <button
          className="min-h-12 flex items-center justify-between px-4 font-semibold"
          onClick={toggle}
          aria-label={open ? "Close player" : "Expand player"}
        >
          Listen together {open ? <ChevronDown /> : <ChevronUp />}
        </button>
      )}
      <div className="duet-share">
        {(pending || failed) && <Delivery pair={pair} kind="musicState" />}
        {open && (
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const video = parseSong(draft);
              if (!video) {
                fail(
                  "Paste a single https://music.youtube.com/watch?v=… song link without a playlist or queue.",
                );
                return;
              }
              void change({ op: "select", video });
            }}
          >
            <label className="grid gap-2 font-medium">
              YouTube Music song link
              <input
                className="w-full min-w-0 rounded-xl border border-input px-3 h-12 font-normal"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoComplete="off"
                maxLength={512}
                placeholder="https://music.youtube.com/watch?v=…"
                value={draft}
                onChange={(e) => {
                  write(e.target.value);
                  fail("");
                }}
              />
            </label>
            <p className="text-sm text-muted-foreground">
              Share a song ID with your partner. A link alone can’t verify a
              song. We check available titles and stream information when you
              load YouTube.
            </p>
            {error && <p role="alert">{error}</p>}
            {!pair.connected && (
              <p role="status">Reconnect before sharing music.</p>
            )}
            <Button className="min-h-11" disabled={disabled || !draft.trim()}>
              {song ? "Replace for both" : "Share song"}
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}
const labels: Record<Phase, string> = {
  consent: "Tap to allow YouTube",
  loading: "Loading YouTube…",
  ready: "Ready",
  playing: "Playing",
  paused: "Paused",
  buffering: "Buffering",
  blocked: "Tap to resume",
  failed: "Unavailable",
  away: "Interrupted",
  ended: "Ended",
};
function time(value: number) {
  const n = Math.floor(value);
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}
function Track({
  pair,
  open,
  song,
  toggle,
  stop,
  disabled,
}: {
  pair: Pair;
  open: boolean;
  song: Song;
  toggle: () => void;
  stop: () => void;
  disabled: boolean;
}) {
  const p = usePlayer(pair, song, open);
  const [drag, scrub] = useState<number>();
  const running = p.actual === "playing" || p.actual === "buffering";
  const canPlay =
    p.enabled &&
    p.actual !== "loading" &&
    p.actual !== "failed" &&
    p.actual !== "consent";
  const label = running
    ? "Pause together"
    : p.command.play && p.actual !== "ended"
      ? "Join playback"
      : "Play together";
  const other = p.partner?.phase;
  const status = !pair.connected
    ? "Offline"
    : !pair.online
      ? "Partner offline"
      : !other
        ? "No recent partner update"
        : other === "consent"
          ? "Partner hasn’t joined"
          : other === "blocked"
            ? "Partner needs to tap"
            : "Partner · " + labels[other].toLowerCase();
  return (
    <>
      <div className="flex min-w-0 gap-1 items-center py-1 px-2 border-b">
        <button
          className="min-w-0 grow text-left flex items-center gap-2 min-h-12"
          aria-label={open ? "Collapse player" : "Expand player"}
          onClick={toggle}
        >
          {p.allowed && p.info ? (
            <img
              alt=""
              referrerPolicy="no-referrer"
              className="rounded-lg size-11 object-cover"
              src={"https://i.ytimg.com/vi/" + song.video + "/hqdefault.jpg"}
            />
          ) : (
            <Disc3 className="shrink-0 text-primary" size={32} />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold" dir="auto">
              {p.info?.title || "YouTube Music"}
              {p.info?.artist ? " · " + p.info.artist : ""}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {labels[p.actual]} · {status}
            </span>
          </span>
          {open ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
        </button>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={canPlay ? label : "Open playback options"}
          disabled={open && !canPlay}
          onClick={canPlay ? p.toggle : toggle}
        >
          {running ? <Pause /> : <Play />}
        </Button>
      </div>
      <div
        className="h-1 bg-muted"
        role="progressbar"
        aria-label="Song progress"
        aria-valuemin={0}
        aria-valuemax={p.duration || undefined}
        aria-valuenow={p.duration ? Math.min(p.duration, p.current) : undefined}
      >
        <div
          className="bg-primary h-full"
          style={{
            width:
              (p.duration ? Math.min(100, (p.current / p.duration) * 100) : 0) +
              "%",
          }}
        />
      </div>
      <div
        className="duet-video"
        ref={p.host}
        data-mounted={p.enabled && p.actual !== "failed"}
      />
      {open && (
        <div className="grid gap-2 p-3 border-b">
          <div className="text-sm text-muted-foreground wrap-anywhere">
            <p className="font-medium text-foreground" dir="auto">
              {p.info?.title || song.video}
            </p>
            {p.info?.artist && <p dir="auto">{p.info.artist}</p>}
            <p role="status">
              {pair.connected ? "Connected" : "Offline"} · {status}
            </p>
          </div>
          {p.reason && <p className="text-sm">{p.reason}</p>}
          {p.error && <p role="alert">{p.error}</p>}
          {p.syncError && <p role="alert">{p.syncError}</p>}
          {!p.allowed ? (
            <>
              <p className="text-sm">
                YouTube needs a visible video player. There’s no audio-only or
                background mode. Allowing it loads Google’s player, metadata and
                artwork for this selection. Google receives your IP address and
                may use cookies.
              </p>
              <Button
                className="min-h-11"
                disabled={!!p.reason}
                onClick={p.enable}
              >
                Allow YouTube
              </Button>
            </>
          ) : (
            <>
              {p.actual === "failed" && (
                <Button onClick={p.enable}>Retry player</Button>
              )}
              {p.actual === "blocked" && (
                <p>Playback needs a tap on this device.</p>
              )}
              {canPlay && (
                <>
                  <label className="flex gap-2 items-center text-sm tabular-nums">
                    {time(drag ?? p.current)}
                    <input
                      className="h-11 min-w-0 flex-1 accent-primary"
                      aria-label="Seek together"
                      type="range"
                      min="0"
                      max={p.duration}
                      step="0.1"
                      value={drag ?? Math.min(p.duration, p.current)}
                      disabled={!p.duration}
                      onChange={(e) => scrub(+e.currentTarget.value)}
                      onPointerUp={(e) => {
                        p.seek(+e.currentTarget.value);
                        scrub(undefined);
                      }}
                      onPointerCancel={() => scrub(undefined)}
                      onKeyUp={(e) => {
                        if (drag !== undefined) p.seek(+e.currentTarget.value);
                        scrub(undefined);
                      }}
                      onBlur={() => scrub(undefined)}
                    />
                    {time(p.duration)}
                  </label>
                  <Button className="min-h-11" onClick={p.toggle}>
                    {label}
                  </Button>
                </>
              )}
              <Button variant="outline" className="min-h-11" onClick={p.leave}>
                Leave on this device
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            className="min-h-11"
            disabled={disabled}
            onClick={stop}
          >
            <Square />
            Stop for both
          </Button>
        </div>
      )}
    </>
  );
}
