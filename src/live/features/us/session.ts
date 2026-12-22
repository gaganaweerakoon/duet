import type { Peer } from "../../peer";
import {
  type Action,
  type Ink,
  type Side,
  type Operation,
  type Snapshot,
  bytes,
  ink,
  integer,
  materialize,
  object,
  other,
  seconds,
  snapshot,
  snapshotLimit,
  token,
  validAction,
  validSnapshot,
} from "./state";

const frameLimit = 48 * 1024;
const logLimit = 768 * 1024;
const eventLimit = 512;
const storageKey = "duet-live-us-snapshot-v1";
type Proposal = {
  key: string;
  until: number;
  state: "offering" | "incoming" | "accepted";
  data?: Snapshot;
};
type Pending = { frame: string; sent: number; attempts: number };

// One instance per connected Peer. IDs are scoped by both hello nonces.
// Only the next unacknowledged operation is on the wire; previews are expendable.
export class Session {
  readonly side: Side;
  readonly remote: Side;
  private readonly nonce = crypto.randomUUID();
  private partner = "";
  private channel: RTCDataChannel;
  private timer = 0;
  private ended = false;
  private helloStart = performance.now();
  private helloAt = -Infinity;
  private rateAt = 0;
  private received = 0;
  private clock = 0;
  private sent = 0;
  private seen = 0;
  private remoteClock = 0;
  private log: Operation[] = [];
  private sizes = { a: 0, b: 0 };
  private queue: Pending[] = [];
  private previewUntil = 0;
  private buzzAt = -Infinity;
  private anchor = { position: 0, time: 0 };
  private lastPulse = 0;
  private peerPulse = 0;
  phase: "connecting" | "ready" | "unsupported" | "closed" = "connecting";
  data = materialize([]);
  preview?: Ink;
  proposal?: Proposal;
  notice = "";
  vibrate = false;
  get pending() {
    return this.queue.length;
  }
  get ready() {
    return this.phase === "ready" && !this.ended;
  }
  get stalled() {
    return (this.queue[0]?.attempts ?? 0) >= 4;
  }
  get busy() {
    return !this.ready || !!this.proposal || this.pending >= 16;
  }
  get position() {
    const delta = this.data.music.playing
      ? (performance.now() - this.anchor.time) / 1000
      : 0;
    return Math.min(40, this.anchor.position + delta);
  }
  constructor(
    peer: Peer,
    private change: () => void,
  ) {
    this.side = peer.pc.localDescription?.type === "offer" ? "a" : "b";
    this.remote = other(this.side);
    this.channel = peer.pc.createDataChannel("duet-us-v1", {
      negotiated: true,
      ordered: true,
      id: 6,
    });
    this.channel.addEventListener("open", this.tick);
    this.channel.addEventListener("message", this.receive);
    this.channel.addEventListener("close", this.fail);
    this.channel.addEventListener("error", this.fail);
    window.addEventListener("pagehide", this.fail);
    this.timer = window.setInterval(this.tick, 250);
    this.tick();
  }
  dispose() {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.timer);
    window.removeEventListener("pagehide", this.fail);
    const ch = this.channel;
    ch.removeEventListener("open", this.tick);
    ch.removeEventListener("message", this.receive);
    ch.removeEventListener("close", this.fail);
    ch.removeEventListener("error", this.fail);
    ch.close();
    this.queue = [];
    this.log = [];
    this.preview = undefined;
    this.proposal = undefined;
    this.data = materialize([]);
  }
  private fail = () => {
    this.phase = "closed";
    this.dispose();
    this.report(
      "Activities disconnected. Unconfirmed changes may be lost. Reconnect Live chat to try again.",
    );
  };
  report(message: string) {
    this.notice = message;
    this.change();
    return false;
  }

  private raw(frame: string) {
    if (
      this.ended ||
      this.channel.readyState !== "open" ||
      this.channel.bufferedAmount > 128 * 1024
    )
      return false;
    try {
      this.channel.send(frame);
      return true;
    } catch {
      return false;
    }
  }
  private frame(body: object) {
    return JSON.stringify({
      v: 1,
      from: this.nonce,
      to: this.partner,
      ...body,
    });
  }
  private send(body: object) {
    return this.ready && this.raw(this.frame(body));
  }
  private tick = () => {
    const now = performance.now();
    if (!this.ready) {
      if (now - this.helloStart > 6000) {
        if (this.phase === "connecting") {
          this.phase = "unsupported";
          this.change();
        }
      } else if (now - this.helloAt >= 750) {
        this.helloAt = now;
        this.raw(JSON.stringify({ kind: "hello", v: 1, from: this.nonce }));
      }
      return;
    }
    if (this.proposal && this.proposal.until < now) {
      // Never apply a late, previously approved overwrite to new edits.
      if (this.proposal.state === "accepted") {
        this.fail();
        return;
      }
      this.cancelRestore("Restore timed out. Ask again.");
    }
    if (this.preview && this.previewUntil < now) {
      this.preview = undefined;
      this.change();
    }
    this.flush();
  };
  retry() {
    if (this.ended) return;
    if (!this.ready) {
      this.phase = "connecting";
      this.helloStart = performance.now();
      this.helloAt = -Infinity;
    } else if (this.queue.length) {
      this.queue[0].attempts = 0;
    }
    this.tick();
    this.change();
  }
  private flush() {
    const head = this.queue[0];
    if (!head || head.attempts >= 8) return;
    const now = performance.now();
    if (head.attempts && now - head.sent < Math.min(4000, 600 * head.attempts))
      return;
    this.raw(head.frame);
    head.sent = now;
    head.attempts++;
    if (head.attempts === 4) this.change();
  }

  private receive = (event: MessageEvent) => {
    const now = performance.now();
    if (now - this.rateAt >= 1000) {
      this.rateAt = now;
      this.received = 0;
    }
    if (++this.received > 160) {
      this.fail();
      return;
    }
    const raw = event.data;
    if (
      typeof raw !== "string" ||
      raw.length > frameLimit ||
      bytes(raw) > frameLimit
    )
      return;
    let m: unknown;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!object(m) || m.v !== 1 || !token(m.from) || m.from === this.nonce)
      return;
    if (this.partner && m.from !== this.partner) return;
    if (m.kind === "hello" || (m.kind === "welcome" && m.to === this.nonce)) {
      this.partner = m.from;
      if (m.kind === "hello") this.raw(this.frame({ kind: "welcome" }));
      if (!this.ready) {
        this.phase = "ready";
        this.change();
      }
      return;
    }
    if (!this.ready || m.to !== this.nonce) return;
    switch (m.kind) {
      case "ack":
        if (this.pending && m.seq === this.sent - this.pending + 1) {
          this.queue.shift();
          this.flush();
          this.change();
        }
        break;
      case "op": {
        if (!integer(m.seq, eventLimit, 1)) return;
        if (m.seq <= this.seen) {
          this.send({ kind: "ack", seq: m.seq });
          return;
        }
        if (
          m.seq !== this.seen + 1 ||
          !integer(m.time, this.clock + 1, this.remoteClock + 1) ||
          !validAction(m.action)
        )
          return;
        if (this.sizes[this.remote] + bytes(raw) > logLimit) return;
        const a = m.action;
        if (a.kind === "restore") {
          if (
            this.proposal?.state !== "accepted" ||
            a.key !== this.proposal.key ||
            this.proposal.until < now
          )
            return;
          this.proposal = undefined;
          this.notice = "Shared snapshot restored.";
        } else if (this.proposal && a.kind !== "music") {
          this.cancelRestore(
            "Activities changed. Review them before restoring.",
          );
        }
        this.seen = m.seq;
        this.remoteClock = m.time;
        this.apply(
          { side: this.remote, time: m.time, seq: m.seq, action: a },
          bytes(raw),
        );
        this.send({ kind: "ack", seq: m.seq });
        if (
          a.kind === "gift" &&
          this.vibrate &&
          now - this.buzzAt > 1200 &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          this.buzzAt = now;
          try {
            navigator.vibrate?.(55);
          } catch {
            /* Haptics are optional. */
          }
        }
        break;
      }
      case "preview":
        if (
          m.board === this.data.board &&
          m.after === this.seen &&
          (m.ink === null || ink(m.ink))
        ) {
          this.preview = m.ink ?? undefined;
          this.previewUntil = now + 2000;
          this.change();
        }
        break;
      case "pulse":
        if (
          this.data.music.playing &&
          this.data.music.side === this.remote &&
          m.id === this.data.music.id &&
          integer(m.n, Number.MAX_SAFE_INTEGER, this.peerPulse + 1) &&
          seconds(m.position)
        ) {
          this.peerPulse = m.n;
          this.anchor = { position: m.position, time: now };
        }
        break;
      case "offer":
        if (!token(m.key) || m.key === this.proposal?.key) return;
        if (
          this.proposal ||
          this.pending ||
          m.sent !== this.seen ||
          m.seen !== this.sent ||
          this.data.music.playing
        ) {
          this.send({ kind: "decline", key: m.key });
          return;
        }
        this.proposal = { key: m.key, until: now + 30000, state: "incoming" };
        this.change();
        break;
      case "accept": {
        const p = this.proposal;
        if (
          p?.state !== "offering" ||
          m.key !== p.key ||
          !p.data ||
          p.until < now
        )
          return;
        this.proposal = undefined;
        if (!this.act({ kind: "restore", key: p.key, data: p.data }))
          this.send({ kind: "decline", key: p.key });
        break;
      }
      case "decline":
        if (this.proposal && m.key === this.proposal.key) {
          this.proposal = undefined;
          this.report("Restore declined or no longer available.");
        }
    }
  };
  private apply(op: Operation, size: number) {
    this.sizes[op.side] += size;
    this.clock = Math.max(op.time, this.clock);
    this.log.push(op);
    // A causal successor always has a greater Lamport time. At a tie
    // both endpoints apply the offerer's action first, then the answerer's.
    this.log.sort(
      (x, y) =>
        x.time - y.time || (x.side === y.side ? 0 : x.side < y.side ? -1 : 1),
    );
    const before = this.data;
    this.data = materialize(this.log);
    if (
      (op.side === this.remote && op.action.kind === "stroke") ||
      before.board !== this.data.board
    )
      this.preview = undefined;
    if (this.data.music.id !== before.music.id) {
      this.anchor = {
        position: this.data.music.seconds,
        time: performance.now(),
      };
      this.peerPulse = 0;
    }
    this.change();
  }
  act(action: Action) {
    // Leave one queue slot for a pause on exit during a rapid burst.
    const stopping =
      action.kind === "music" &&
      !action.value.playing &&
      this.data.music.playing;
    if (
      (!stopping && this.busy) ||
      !this.ready ||
      this.pending >= 17 ||
      !validAction(action)
    )
      return this.report("Cannot share this change right now.");
    const seq = this.sent + 1,
      time = this.clock + 1;
    const frame = this.frame({ kind: "op", seq, time, action });
    const size = bytes(frame);
    if (
      size > frameLimit ||
      this.sizes[this.side] + size > logLimit ||
      seq > eventLimit
    )
      return this.report(
        "Activity limit reached. Save a snapshot and start a new Live chat.",
      );
    this.notice = "";
    this.sent = seq;
    this.queue.push({ frame, attempts: 0, sent: 0 });
    this.apply({ side: this.side, seq, time, action }, size);
    this.flush();
    return true;
  }
  sketch(board: string, ink: Ink | null) {
    if (!this.pending && !this.proposal)
      this.send({ kind: "preview", board, after: this.sent, ink });
  }
  pulse(position: number) {
    const music = this.data.music;
    if (music.side !== this.side || !music.playing || !seconds(position))
      return;
    this.anchor = { position, time: performance.now() };
    this.send({ kind: "pulse", id: music.id, n: ++this.lastPulse, position });
  }

  save() {
    if (this.pending || this.busy)
      return this.report("Wait for changes to sync before saving.");
    try {
      const value = JSON.stringify(snapshot(this.data, this.side));
      if (bytes(value) > snapshotLimit)
        return this.report(
          "Snapshot exceeds 40 KiB. Reduce notes or strokes first.",
        );
      localStorage.setItem(storageKey, value);
      this.report("Snapshot saved on this device.");
    } catch {
      this.report("Could not save. Check browser storage.");
    }
  }
  forget() {
    try {
      if (this.proposal?.state === "offering") this.cancelRestore();
      localStorage.removeItem(storageKey);
      this.report("Local snapshot cleared.");
    } catch {
      this.report("Could not clear browser storage.");
    }
  }
  offer() {
    if (this.pending || this.busy || this.data.music.playing)
      return this.report("Pause music and wait for all changes to sync.");
    try {
      const value = localStorage.getItem(storageKey);
      if (!value) return this.report("No saved snapshot on this device.");
      if (value.length > snapshotLimit || bytes(value) > snapshotLimit)
        throw Error();
      const data: unknown = JSON.parse(value);
      if (!validSnapshot(data)) throw Error();
      const key = crypto.randomUUID();
      if (!this.send({ kind: "offer", key, sent: this.sent, seen: this.seen }))
        return this.report("Could not offer the snapshot. Try again.");
      this.proposal = {
        key,
        state: "offering",
        data,
        until: performance.now() + 30000,
      };
      this.report("");
    } catch {
      this.report("Cannot read this snapshot. Check storage or clear it.");
    }
  }
  accept() {
    const p = this.proposal;
    if (p?.state !== "incoming" || p.until < performance.now()) return;
    if (!this.send({ kind: "accept", key: p.key }))
      return this.report("Could not accept. Try again.");
    p.state = "accepted";
    p.until = performance.now() + 30000;
    this.change();
  }
  cancelRestore(reason = "Restore canceled.") {
    if (this.proposal) this.send({ kind: "decline", key: this.proposal.key });
    this.proposal = undefined;
    this.report(reason);
  }
}
