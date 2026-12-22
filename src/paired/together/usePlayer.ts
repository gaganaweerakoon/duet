import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Pair } from "./events";
import {
  initial,
  positionAt,
  seconds,
  timeline,
  type Phase,
  type Song,
  type Command,
} from "./music";
import { mountPlayer, type Info, type Player } from "./youtube";

// Unload rather than leave an offscreen or obscured player running. Observe the
// shell's call signal as well as modal overlays, backgrounding and small screens.
function useInterruption(open: boolean) {
  const [reason, set] = useState("");
  const call = useRef(false);
  useLayoutEffect(() => {
    const check = () => {
      const modal = document.querySelector(
        '[role="dialog"]:not([data-listen]),[role="alertdialog"],dialog[open]',
      );
      set(
        call.current
          ? "Call in progress"
          : document.hidden
            ? "Page in background"
            : modal
              ? "Another panel is open"
              : (visualViewport?.height ?? innerHeight) < (open ? 350 : 510)
                ? "Expand the player or turn your phone upright"
                : "",
      );
    };
    const changed = (e: Event) => {
      call.current = (e as CustomEvent).detail?.active === true;
      check();
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    addEventListener("duet:call", changed);
    document.addEventListener("visibilitychange", check);
    visualViewport?.addEventListener("resize", check);
    check();
    return () => {
      observer.disconnect();
      removeEventListener("duet:call", changed);
      document.removeEventListener("visibilitychange", check);
      visualViewport?.removeEventListener("resize", check);
    };
  }, [open]);
  return reason;
}

export function usePlayer(pair: Pair, song: Song, open: boolean) {
  const [allowed, allow] = useState(false);
  const [attempt, retry] = useState(0);
  const [phase, setPhase] = useState<Phase>("consent");
  const [error, fail] = useState("");
  const [syncError, report] = useState("");
  const [info, identify] = useState<Info>();
  const [current, measure] = useState(0);
  const [duration, length] = useState(0);
  const [clock, tick] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<Player | undefined>(undefined);
  const joined = useRef(false);
  const intent = useRef<"start" | "join" | null>(null);
  const running = useRef(false);
  const lastCorrection = useRef(0);
  const pending = useRef(false);
  const queued = useRef<{ play: boolean; position: number; at: number } | null>(
    null,
  );
  const command = useRef(initial(song));
  const live = useRef(pair);
  const interruption = useInterruption(open);
  const reason = pair.connected ? interruption : "Connection lost";
  const enabled = allowed && !reason;
  const now = pair.now();
  const frames = useMemo(
    () => pair.events.filter((e) => e?.kind === "music"),
    [pair.events],
  );
  const state = timeline(frames, song, now, command.current);
  const actual: Phase = !allowed ? "consent" : reason ? "away" : phase;
  useLayoutEffect(() => {
    live.current = pair;
    command.current = state.command;
  });
  const frame = { v: 1, track: song.key, video: song.video };
  // At most one network write and one superseding intent. Don't lose a fast
  // pause behind a play, or flood the relay while someone scrubs a slider.
  const notify = async (play: boolean, position: number) => {
    if (!live.current.connected || !seconds(position)) return;
    queued.current = { play, position, at: Math.round(live.current.now()) };
    if (pending.current) return;
    pending.current = true;
    report("");
    try {
      while (queued.current) {
        const next = queued.current;
        queued.current = null;
        if (!live.current.connected || live.current.now() - next.at > 12000)
          throw Error();
        await live.current.send("music", { ...frame, op: "command", ...next });
      }
    } catch {
      queued.current = null;
      report("Control didn’t sync. Check your connection and retry.");
      joined.current = false;
      intent.current = null;
      running.current = false;
      player.current?.pauseVideo();
      setPhase("blocked");
    } finally {
      pending.current = false;
    }
  };
  const ack = useRef({ key: "", at: 0 });
  useEffect(() => {
    if (!pair.connected) {
      ack.current.key = "";
      return;
    }
    const key = actual + state.command.id;
    if (
      ack.current.key === key &&
      (actual !== "playing" || now - ack.current.at < 4000)
    )
      return;
    if (ack.current.key && now - ack.current.at < 350) return;
    ack.current = { key, at: now };
    const position = seconds(current) ? current : 0;
    void pair
      .send("music", {
        ...frame,
        op: "ack",
        phase: actual,
        at: Math.round(now),
        position,
        command: state.command,
      })
      .catch(() => {
        if (ack.current.key === key) ack.current = { key: "", at: now };
      });
  }, [actual, state.command.id, clock, pair.connected]);

  useEffect(() => {
    // Refresh the time-limited presence acknowledgment without changing the timeline.
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  function seekLocal(p: Player, position: number) {
    lastCorrection.current = performance.now();
    p.seekTo(position, true);
  }
  function start(p: Player, cmd: Command) {
    joined.current = true;
    const atEnd =
      p.getDuration() > 0 &&
      positionAt(cmd, live.current.now()) >= p.getDuration();
    intent.current = cmd.play && !atEnd ? "join" : "start";
    lastCorrection.current = performance.now();
    const target = positionAt(cmd, live.current.now());
    const duration = p.getDuration();
    if (cmd.play || Math.abs(target - p.getCurrentTime()) > 0.75)
      seekLocal(p, duration > 0 && target >= duration ? 0 : target);
    setPhase("buffering");
    p.playVideo();
  }
  useEffect(() => {
    if (!enabled || !host.current) return;
    let disposed = false;
    let lastApplied = "";
    let lastPlay = 0;
    let lastSample = 0;
    let lastTime = 0;
    let stall = 0;
    fail("");
    setPhase("loading");
    const blocked = () => {
      joined.current = false;
      intent.current = null;
      running.current = false;
      setPhase("blocked");
    };
    function stateChange(code: number) {
      const p = player.current;
      if (!p || disposed) return;
      const pos = p.getCurrentTime();
      const cmd = command.current;
      if (code === 1) {
        if (!seconds(pos)) return;
        const startHere =
          intent.current === "start" ||
          (!intent.current && !cmd.play && !running.current);
        const resuming = !!intent.current;
        intent.current = null;
        joined.current = true;
        running.current = true;
        lastTime = pos;
        lastSample = performance.now();
        stall = 0;
        setPhase("playing");
        if (startHere) void notify(true, pos);
        else if (resuming) lastCorrection.current = 0;
      } else if (code === 3) {
        setPhase("buffering");
      } else if (code === 2 || code === 0) {
        if (intent.current && code !== 0) return;
        const native = running.current;
        running.current = false;
        intent.current = null;
        setPhase(code === 0 ? "ended" : "paused");
        if (native && cmd.play) void notify(false, code === 0 ? 0 : pos);
      }
    }
    const destroy = mountPlayer(host.current, song.video, {
      info: identify,
      ready(p) {
        player.current = p;
        setPhase("ready");
        lastApplied = "";
      },
      state: stateChange,
      blocked,
      error(message) {
        player.current = undefined;
        blocked();
        setPhase("failed");
        fail(message);
      },
    });
    const timer = setInterval(() => {
      const p = player.current;
      if (!p || disposed) return;
      const cmd = command.current;
      const stamp = performance.now();
      const pos = p.getCurrentTime(),
        duration = p.getDuration(),
        code = p.getPlayerState();
      if (seconds(duration) && duration > 0) length(duration);
      if (!seconds(pos)) return;
      measure(pos);
      const target = positionAt(cmd, live.current.now());
      const ended = duration > 0 && target >= duration;
      if (
        intent.current &&
        stamp - lastCorrection.current > 8000 &&
        code !== 1
      ) {
        blocked();
        p.pauseVideo();
        return;
      }
      if (pending.current) return;
      if (cmd.id !== lastApplied) {
        lastApplied = cmd.id;
        if (cmd.play && !ended) {
          if (
            joined.current &&
            running.current &&
            code === 1 &&
            Math.abs(target - pos) > 0.75
          ) {
            seekLocal(p, target);
          } else if (joined.current && !running.current && !intent.current) {
            lastPlay = stamp;
            start(p, cmd);
          }
        } else if (cmd.seq > 0) {
          intent.current = null;
          running.current = false;
          p.pauseVideo();
          if (joined.current && !ended && Math.abs(target - pos) > 0.35)
            seekLocal(p, target);
          setPhase(ended ? "ended" : "paused");
        }
      }
      if (!running.current || code !== 1 || !cmd.play) return;
      if (ended) {
        running.current = false;
        void notify(false, 0);
        p.pauseVideo();
        setPhase("ended");
        return;
      }
      if (lastTime === pos) {
        if (++stall >= 6) setPhase("buffering");
      } else {
        if (stall >= 6) setPhase("playing");
        stall = 0;
        // Distinguish a native player scrub from ordinary drift. Don't broadcast
        // corrective seeks or stalls back as user actions.
        if (
          lastSample &&
          stamp - lastSample < 700 &&
          stamp - lastCorrection.current > 1800 &&
          Math.abs(pos - lastTime - (stamp - lastSample) / 1000) > 2.5
        ) {
          void notify(true, pos);
          lastCorrection.current = stamp;
        }
      }
      lastSample = stamp;
      lastTime = pos;
      if (
        !stall &&
        stamp - lastCorrection.current > 1700 &&
        stamp - lastPlay > 600 &&
        Math.abs(target - pos) > 0.75
      ) {
        seekLocal(p, target);
      }
    }, 250);
    return () => {
      disposed = true;
      queued.current = null;
      clearInterval(timer);
      running.current = false;
      intent.current = null;
      player.current = undefined;
      destroy();
    };
  }, [enabled, attempt]);

  function toggle() {
    const p = player.current;
    if (!p) return;
    if (running.current || intent.current) {
      running.current = false;
      intent.current = null;
      const position = p.getCurrentTime();
      p.pauseVideo();
      setPhase("paused");
      void notify(false, position);
    } else start(p, command.current);
  }
  function seek(position: number) {
    const p = player.current;
    if (!p || !seconds(position) || position > duration) return;
    seekLocal(p, position);
    measure(position);
    void notify(running.current || !!intent.current, position);
  }
  return {
    allowed,
    enable: () => {
      allow(true);
      setPhase("loading");
      retry((n) => n + 1);
    },
    leave: () => {
      joined.current = false;
      allow(false);
      measure(0);
      length(0);
      identify(undefined);
      setPhase("consent");
      fail("");
      report("");
    },
    host,
    enabled,
    actual,
    error,
    syncError,
    reason,
    info,
    current,
    duration,
    toggle,
    seek,
    command: state.command,
    partner: state.partner,
  };
}
