import { CallQuality } from "../../live/features/media/quality";
import { object, unique, type Pair, type Item } from "./model";

type Phase = "permission" | "ringing" | "incoming" | "connecting" | "connected";
type Outcome = "declined" | "missed" | "busy" | "ended" | "canceled" | "failed";
type Signal = { id: string } & (
  | { action: "ring"; video: boolean; sdp: string }
  | { action: "answer"; sdp: string }
  | { action: "end"; outcome: Outcome }
);
const outcomes: Record<Outcome, string> = {
  declined: "Call declined",
  busy: "Partner is busy",
  missed: "Call timed out",
  canceled: "Call canceled",
  ended: "Call ended",
  failed: "Call interrupted",
};
function parse(item: Item, now: number): Signal | undefined {
  const d = item.data;
  if (
    item.kind !== "call" ||
    item.failed ||
    item.pending ||
    !item.expires ||
    !Number.isSafeInteger(item.expires) ||
    item.expires <= now ||
    item.at > now + 3000 ||
    now - item.at > 45000 ||
    !object(d)
  )
    return;
  const { action, id, video, sdp, outcome } = d;
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
  )
    return;
  if (
    action === "end" &&
    typeof outcome === "string" &&
    Object.hasOwn(outcomes, outcome)
  )
    return { action, id, outcome: outcome as Outcome };
  if (
    typeof sdp !== "string" ||
    sdp.length > 48000 ||
    !sdp.startsWith("v=0") ||
    !sdp.includes("a=fingerprint:") ||
    sdp.includes("\0")
  )
    return;
  const lines = sdp.match(/^m=\w+/gm)?.join(",");
  if (lines !== "m=audio" && lines !== "m=audio,m=video") return;
  if (
    action === "ring" &&
    typeof video === "boolean" &&
    video === lines.includes("video")
  )
    return { action, id, video, sdp };
  if (action === "answer") return { action, id, sdp };
}
export type Call = {
  id: string;
  own: boolean;
  video: boolean;
  stage: Phase;
  offer?: string;
  local?: MediaStream;
  remote?: MediaStream;
  muted?: boolean;
  hidden?: boolean;
  rear?: boolean;
  switching?: boolean;
  notice?: string;
  relay?: string;
  started?: number;
};
type Snapshot = { call?: Call; message?: string };
type Session = {
  id: string;
  pc?: RTCPeerConnection;
  life: AbortController;
  local?: MediaStream;
  remote: MediaStream;
  remoteReady: boolean;
  announced: boolean;
};
const stop = (stream?: MediaStream) =>
  stream?.getTracks().forEach((t) => t.stop());
const videoSettings = (rear: boolean): MediaTrackConstraints => ({
  facingMode: rear ? { exact: "environment" } : { ideal: "user" },
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 24, max: 30 },
});
async function description(pc: RTCPeerConnection, signal: AbortSignal) {
  await pc.setLocalDescription();
  signal.throwIfAborted();
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timeout);
        pc.removeEventListener("icegatheringstatechange", check);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      function check() {
        if (pc.iceGatheringState === "complete") finish();
      }
      const timeout = window.setTimeout(finish, 4500);
      signal.addEventListener("abort", finish, { once: true });
      pc.addEventListener("icegatheringstatechange", check);
      check();
    });
  signal.throwIfAborted();
  const sdp = pc.localDescription?.sdp;
  if (!sdp?.includes("a=candidate:") || sdp.length > 48000)
    throw Error("No usable media route");
  return sdp;
}
export class Dialer {
  private session?: Session;
  private state: Snapshot = {};
  private seen = new Set<string>();
  private deadline = 0;
  private reconnect = 0;
  private listeners = new Set<() => void>();
  readonly quality = new CallQuality();
  constructor(private pair: Pair) {}
  snapshot = () => this.state;
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  private set(state: Snapshot) {
    const change = !!this.state.call !== !!state.call;
    this.state = state;
    if (change)
      window.dispatchEvent(
        new CustomEvent("duet:call", { detail: { active: !!state.call } }),
      );
    this.listeners.forEach((cb) => cb());
  }
  dismiss = () => {
    if (!this.session) this.set({});
  };
  private patch(s: Session, changes: Partial<Call>) {
    if (this.session === s && this.state.call)
      this.set({ call: { ...this.state.call, ...changes } });
  }
  private timeout(s: Session, ms: number, outcome: Outcome) {
    clearTimeout(this.deadline);
    this.deadline = window.setTimeout(() => {
      if (this.session === s)
        this.end(
          outcome,
          true,
          outcome === "failed"
            ? "Couldn’t establish media. Check permissions or network. A TURN relay may be required."
            : undefined,
        );
    }, ms);
  }
  private start(call: Call) {
    const s: Session = {
      id: call.id,
      life: new AbortController(),
      remote: new MediaStream(),
      remoteReady: false,
      announced: !call.own,
    };
    this.session = s;
    this.set({ call });
    return s;
  }
  dial(video: boolean) {
    if (this.session) return;
    if (
      !this.pair.connected ||
      !window.RTCPeerConnection ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      this.set({
        message: "Calls need a secure browser, media access and a connection.",
      });
      return;
    }
    const s = this.start({
      id: crypto.randomUUID(),
      own: true,
      stage: "permission",
      video,
    });
    this.timeout(s, 45000, "failed");
    void this.prepare(s);
  }
  answer() {
    const s = this.session;
    if (!s || this.state.call?.stage !== "incoming") return;
    this.patch(s, { stage: "permission" });
    void this.prepare(s);
  }
  update(pair: Pair) {
    this.pair = pair;
    if (pair.unpairPending) {
      this.dispose();
      return;
    }
    const now = pair.now();
    const items = unique(pair.events).filter((e) => e.kind === "call");
    const signals = items.map((item) => ({ item, signal: parse(item, now) }));
    const answered = new Set(
      signals.flatMap(({ signal }) =>
        signal && signal.action !== "ring" ? [signal.id] : [],
      ),
    );
    const previous = this.seen;
    this.seen = new Set(items.map((e) => e.id));
    for (const { item, signal: m } of signals) {
      if (!m || previous.has(item.id) || item.own) continue;
      const s = this.session;
      if (m.action === "ring") {
        if (answered.has(m.id) || s?.id === m.id) continue;
        const remaining = 35000 - (now - item.at);
        if (remaining < 1) continue;
        if (
          s ||
          !window.RTCPeerConnection ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          void pair
            .send("call", {
              action: "end",
              id: m.id,
              outcome: s ? "busy" : "failed",
            })
            .catch(() => {});
          continue;
        }
        const ring = this.start({
          id: m.id,
          own: false,
          stage: "incoming",
          video: m.video,
          offer: m.sdp,
        });
        this.timeout(ring, remaining, "missed");
      } else if (s?.id === m.id) {
        if (m.action === "end") {
          this.end(m.outcome, false);
          continue;
        }
        if (this.state.call?.stage === "ringing" && this.state.call.own) {
          this.patch(s, { stage: "connecting" });
          this.timeout(s, 22000, "failed");
          void this.accept(s, m.sdp);
        }
      }
    }
  }
  private async prepare(s: Session) {
    const call = this.state.call!;
    const signal = s.life.signal;
    let acquired = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: call.video ? videoSettings(false) : false,
      });
      if (signal.aborted) {
        stop(stream);
        return;
      }
      s.local = stream;
      if (
        !stream.getAudioTracks().some((t) => t.readyState === "live") ||
        (call.video &&
          !stream.getVideoTracks().some((t) => t.readyState === "live"))
      )
        throw Error();
      acquired = true;
      this.patch(s, { local: stream, stage: "connecting" });
      for (const track of stream.getTracks()) this.watch(s, track);
      // No static relay credentials. The transport may supply short-lived ones.
      const servers = await this.pair.iceServers?.().catch(() => undefined);
      signal.throwIfAborted();
      const iceServers = servers ?? [];
      const relay = iceServers.some(
        (x) =>
          [x.urls].flat().some((u) => /^turns?:/.test(u)) && !!x.credential,
      );
      this.patch(s, {
        relay: !servers
          ? "ICE settings unavailable · Direct only"
          : relay
            ? "TURN configured"
            : "No TURN configured",
      });
      const pc = (s.pc = new RTCPeerConnection({ iceServers }));
      pc.addEventListener(
        "track",
        (e) => {
          if (!signal.aborted) s.remote.addTrack(e.track);
        },
        { signal },
      );
      pc.addEventListener("connectionstatechange", () => this.connection(s), {
        signal,
      });
      if (call.own) {
        pc.addTransceiver("audio", { direction: "sendrecv" });
        if (call.video) pc.addTransceiver("video", { direction: "sendrecv" });
        const sdp = await description(pc, signal);
        this.patch(s, { stage: "ringing" });
        this.timeout(s, 35000, "missed");
        s.announced = true;
        await this.pair.send("call", {
          action: "ring",
          id: s.id,
          video: call.video,
          sdp,
        });
      } else {
        await pc.setRemoteDescription({ type: "offer", sdp: call.offer! });
        signal.throwIfAborted();
        for (const tr of pc.getTransceivers()) tr.direction = "sendrecv";
        await this.publish(s);
        const sdp = await description(pc, signal);
        await this.pair.send("call", { action: "answer", id: s.id, sdp });
        if (signal.aborted) return;
        s.remoteReady = true;
        this.timeout(s, 22000, "failed");
        this.connection(s);
      }
    } catch {
      if (!signal.aborted)
        this.end(
          "failed",
          true,
          acquired
            ? "Unable to connect media. Check the network and call again."
            : "Allow microphone and camera access as needed and try again.",
        );
    }
  }
  private watch(s: Session, track: MediaStreamTrack) {
    track.addEventListener(
      "ended",
      () => {
        if (s.local?.getTracks().includes(track))
          this.end("failed", true, "A media device stopped.");
      },
      { once: true, signal: s.life.signal },
    );
  }
  private async publish(s: Session) {
    // The caller reaches here only after the remote Answer signal.
    await Promise.all(
      s.local!.getTracks().map((t) => {
        const transceiver = s
          .pc!.getTransceivers()
          .find((tr) => tr.receiver.track.kind === t.kind);
        if (!transceiver) throw Error();
        return transceiver.sender.replaceTrack(t);
      }),
    );
    s.life.signal.throwIfAborted();
  }
  private async accept(s: Session, sdp: string) {
    try {
      await s.pc!.setRemoteDescription({ type: "answer", sdp });
      s.life.signal.throwIfAborted();
      await this.publish(s);
      s.remoteReady = true;
      this.connection(s);
    } catch {
      if (this.session === s) this.end("failed");
    }
  }
  private connection(s: Session) {
    if (this.session !== s || !s.pc) return;
    const state = s.pc.connectionState;
    if (state === "failed" || state === "closed") {
      this.end(
        "failed",
        true,
        "Media connection failed. A TURN relay may be needed.",
      );
      return;
    }
    clearTimeout(this.reconnect);
    if (state === "disconnected") {
      this.patch(s, { notice: "Media reconnecting…" });
      this.reconnect = window.setTimeout(() => {
        if (this.session === s) this.end("failed");
      }, 12000);
    }
    if (state !== "connected" || !s.remoteReady) return;
    clearTimeout(this.deadline);
    if (this.state.call?.started) {
      this.patch(s, { notice: undefined });
      return;
    }
    this.patch(s, {
      stage: "connected",
      remote: s.remote,
      started: Date.now(),
      notice: undefined,
    });
    const video = s.pc
      .getSenders()
      .find((sender) => sender.track?.kind === "video");
    this.quality.begin(!!video);
    if (video) this.quality.monitor(video);
    void s.pc
      .getStats()
      .then((stats) => {
        const pair = Array.from(stats.values()).find(
          (r) =>
            r.type === "candidate-pair" &&
            r.nominated &&
            r.state === "succeeded",
        );
        if (pair) {
          const relay = [pair.localCandidateId, pair.remoteCandidateId].some(
            (id) => stats.get(id)?.candidateType === "relay",
          );
          this.patch(s, {
            relay: relay
              ? "Using TURN relay"
              : "Direct media · " + this.state.call?.relay,
          });
        }
      })
      .catch(() => {});
  }
  toggle(video: boolean) {
    const s = this.session,
      call = this.state.call;
    if (!s?.local || !call) return;
    const tracks = video ? s.local.getVideoTracks() : s.local.getAudioTracks();
    const disabled = video ? !call.hidden : !call.muted;
    tracks.forEach((t) => (t.enabled = !disabled));
    this.patch(s, video ? { hidden: disabled } : { muted: disabled });
  }
  async switchCamera() {
    const s = this.session,
      call = this.state.call;
    if (
      !s?.local ||
      !s.pc ||
      !call?.video ||
      call.switching ||
      call.stage !== "connected"
    )
      return;
    const previous = s.local.getVideoTracks()[0];
    const sender = s.pc.getSenders().find((x) => x.track === previous);
    if (!sender) return;
    this.patch(s, { switching: true, notice: undefined });
    let next: MediaStream | undefined;
    let rear = !call.rear;
    const acquire = (back: boolean) =>
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...videoSettings(back),
          facingMode: { exact: back ? "environment" : "user" },
        },
      });
    try {
      try {
        next = await acquire(rear);
      } catch (e) {
        // Some Android camera stacks only allow one camera at a time.
        // Release just the previous video track, keeping audio and RTP alive.
        if (!(e instanceof DOMException) || e.name !== "NotReadableError")
          throw e;
        s.life.signal.throwIfAborted();
        previous.stop();
        try {
          next = await acquire(rear);
        } catch {
          s.life.signal.throwIfAborted();
          rear = !rear;
          next = await acquire(rear);
          this.patch(s, {
            notice: "Camera switch unavailable. Restored previous camera.",
          });
        }
      }
      s.life.signal.throwIfAborted();
      const track = next.getVideoTracks()[0];
      if (!track || track.readyState !== "live") throw Error();
      track.enabled = !this.state.call?.hidden;
      await sender.replaceTrack(track);
      s.life.signal.throwIfAborted();
      track.enabled = !this.state.call?.hidden;
      const local = new MediaStream([...s.local.getAudioTracks(), track]);
      s.local = local;
      this.watch(s, track);
      previous.stop();
      for (const extra of next.getTracks()) if (extra !== track) extra.stop();
      this.patch(s, { local, rear });
      this.quality.monitor(sender);
    } catch {
      stop(next);
      this.patch(s, {
        notice: "Camera switch unavailable. Check device access.",
      });
    } finally {
      this.patch(s, { switching: false });
    }
  }
  end(reason?: Outcome, notify = true, message?: string) {
    const s = this.session,
      call = this.state.call;
    if (!s || !call) return;
    const outcome =
      reason ??
      (call.started
        ? "ended"
        : call.stage === "incoming"
          ? "declined"
          : "canceled");
    this.release(s);
    this.set({
      message:
        message ??
        (outcome === "ended" || outcome === "canceled"
          ? undefined
          : outcomes[outcome]),
    });
    const api = this.pair;
    if (s.announced && notify)
      void api.send("call", { action: "end", id: s.id, outcome }).catch(() => {
        if (!this.session)
          this.set({
            message: "Call stopped locally. Couldn’t notify your partner.",
          });
      });
    if (call.own && s.announced)
      void api
        .send("callLog", {
          id: s.id,
          video: call.video,
          outcome,
          seconds: call.started
            ? Math.max(0, Math.floor((Date.now() - call.started) / 1000))
            : 0,
        })
        .catch(() => {});
  }
  private release(s: Session) {
    this.session = undefined;
    clearTimeout(this.deadline);
    clearTimeout(this.reconnect);
    s.life.abort();
    this.quality.stop();
    stop(s.local);
    stop(s.remote);
    for (const sender of s.pc?.getSenders() ?? [])
      void sender.replaceTrack(null).catch(() => {});
    s.pc?.close();
  }
  dispose = () => {
    if (this.session) this.release(this.session);
    this.set({});
    this.seen.clear();
  };
}
