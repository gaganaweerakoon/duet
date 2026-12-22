// A stepped video budget, with headroom for voice and congestion control.
// Frame dimensions and throughput in the UI always come from outbound RTP.
const levels = [
  { maxBitrate: 280_000, scaleResolutionDownBy: 3 },
  { maxBitrate: 550_000, scaleResolutionDownBy: 2 },
  { maxBitrate: 1_100_000, scaleResolutionDownBy: 1.5 },
  { maxBitrate: 2_000_000, scaleResolutionDownBy: 1 },
];
type State = {
  active: boolean;
  video?: boolean;
  stats?: string;
  adaptive?: boolean;
  constrained?: boolean;
};
type Sample = { timestamp: number; bytesSent: number; ssrc: number };
export class CallQuality {
  private state: State = { active: false };
  private listeners = new Set<() => void>();
  private timer = 0;
  private generation = 0;
  snapshot = () => this.state;
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  private set(state: State) {
    this.state = state;
    this.listeners.forEach((l) => l());
  }
  begin(video: boolean) {
    this.stop();
    this.set({ active: true, video });
  }
  stop() {
    this.generation++;
    clearTimeout(this.timer);
    if (this.state.active) this.set({ active: false });
  }
  monitor(sender: RTCRtpSender) {
    const session = ++this.generation;
    clearTimeout(this.timer);
    const track = sender.track;
    const current = () =>
      session === this.generation &&
      !!track &&
      sender.track === track &&
      track.readyState === "live";
    let previous: Sample | undefined,
      level = levels.length - 1,
      healthy = 0,
      missing = 0,
      weak = 0;
    let adjustable = typeof sender.setParameters === "function";
    let applied = false;
    const unavailable = () => {
      if (current())
        this.set({
          active: true,
          video: true,
          stats: track?.enabled ? "Sender stats unavailable" : "Camera off",
        });
    };
    const sample = async () => {
      if (!current()) return;
      try {
        const stats = await sender.getStats();
        if (!current()) return;
        const reports = Array.from(stats.values());
        const out = reports.find(
          (r) =>
            r.type === "outbound-rtp" && (r.kind ?? r.mediaType) === "video",
        );
        const remote =
          out &&
          reports.find(
            (r) => r.type === "remote-inbound-rtp" && r.localId === out.id,
          );
        const budget = reports.find(
          (r) =>
            r.type === "candidate-pair" &&
            r.nominated &&
            r.state === "succeeded",
        )?.availableOutgoingBitrate;
        if (
          out &&
          Number.isFinite(out.bytesSent) &&
          Number.isFinite(out.timestamp) &&
          previous &&
          previous.ssrc === out.ssrc &&
          out.timestamp > previous.timestamp &&
          out.bytesSent >= previous.bytesSent
        ) {
          missing = 0;
          const kbps = Math.round(
            (8 * (out.bytesSent - previous.bytesSent)) /
              (out.timestamp - previous.timestamp),
          );
          const size =
            out.frameWidth && out.frameHeight
              ? out.frameWidth + " × " + out.frameHeight + " · "
              : "";
          const limit = out.qualityLimitationReason;
          const constrained =
            limit === "bandwidth" ||
            limit === "cpu" ||
            remote?.fractionLost > 0.06 ||
            remote?.roundTripTime > 0.45 ||
            (budget > 0 && budget < levels[level].maxBitrate + 128000);
          weak = constrained ? weak + 1 : 0;
          healthy = !constrained && kbps > 0 ? healthy + 1 : 0;
          let next = level;
          if (weak >= 2) next = Math.max(0, level - 1);
          if (
            healthy >= 6 &&
            level + 1 < levels.length &&
            (!budget || budget > levels[level + 1].maxBitrate + 128000)
          )
            next = level + 1;
          if (adjustable && (!applied || next !== level)) {
            try {
              const params = sender.getParameters();
              if (!params.encodings?.length) throw Error();
              Object.assign(params.encodings[0], levels[next]);
              await sender.setParameters(params);
              if (!current()) return;
              if (level !== next) healthy = weak = 0;
              applied = true;
              level = next;
            } catch {
              adjustable = false;
            }
          }
          if (current())
            this.set({
              active: true,
              video: true,
              stats: track?.enabled ? size + kbps + " kb/s" : "Camera off",
              adaptive: adjustable && applied,
              constrained: constrained || level < levels.length - 1,
            });
        } else if (++missing >= 3) unavailable();
        previous = out;
      } catch {
        previous = undefined;
        unavailable();
      } finally {
        if (current()) this.timer = window.setTimeout(sample, 1200);
      }
    };
    void sample();
  }
}
