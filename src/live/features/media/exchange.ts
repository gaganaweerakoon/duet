import { previewable } from "./raster";
import {
  CHUNK,
  HEADER,
  LIMIT,
  MAX_CONTROL,
  chunk,
  digest,
  parseChunk,
  readMeta,
  validKey,
  type Key,
  type Meta,
  type Command,
} from "./wire";

type Phase = "pending" | "moving" | "checking" | "done" | "failed";
export type Transfer = Key & {
  meta: Meta;
  phase: Phase;
  bytes: number;
  problem?: string;
  file?: Blob;
};
type Snapshot = {
  status: "negotiating" | "ready" | "unavailable" | "closed";
  incoming?: Transfer;
  outgoing?: Transfer;
  notice?: string;
};
type Slot = "incoming" | "outgoing";
type Entry = { attempt: number; identity: string; verified: boolean };
const reasons = {
  decline: "Partner declined the file.",
  cancel: "Partner canceled the transfer.",
  busy: "Partner already has a file open. Ask them to clear it before retrying.",
  invalid: "Partner rejected the file details.",
  corrupt: "File verification failed. No file was saved.",
  timeout: "Transfer timed out.",
  limit: "Partner reached the file or session limit.",
};
const matches = (a: Transfer | undefined, b: Key) =>
  a?.id === b.id && a.attempt === b.attempt;
const running = (a?: Transfer) =>
  a && a.phase !== "done" && a.phase !== "failed";
const OFFER_WAIT = 60_000,
  STALL = 25_000;
const maxOperations = 256;

// Exactly one slot in each direction. An offer never allocates a receive
// buffer. Only explicit acceptance can start the byte pump.
export class Exchange {
  private channel?: RTCDataChannel;
  private state: Snapshot = { status: "negotiating" };
  private listeners = new Set<() => void>();
  private ledger = new Map<string, Entry>();
  private input?: Uint8Array<ArrayBuffer>;
  private output?: Uint8Array<ArrayBuffer>;
  private sentFinish = false;
  private timers = { incoming: 0, outgoing: 0, hello: 0, pump: 0 };
  private lastProgress = 0;
  private rateStart = 0;
  private controls = 0;
  private greeted = false;
  private sentHello = false;
  constructor(
    pc: RTCPeerConnection,
    private callDelay: () => number,
  ) {
    try {
      const dc = (this.channel = pc.createDataChannel("duet-media-v1", {
        negotiated: true,
        ordered: true,
        id: 4,
      }));
      dc.binaryType = "arraybuffer";
      dc.addEventListener("open", this.open);
      dc.addEventListener("message", this.receive);
      dc.addEventListener("error", this.close);
      dc.addEventListener("close", this.close);
    } catch {
      this.close();
    }
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<Snapshot>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((cb) => cb());
  }
  private open = () => {
    if (!this.channel || this.sentHello) return;
    this.sentHello = this.control({ type: "hello", max: LIMIT, chunk: CHUNK });
    if (!this.sentHello) return;
    if (this.greeted) {
      this.update({ status: "ready" });
      return;
    }
    this.timers.hello = window.setTimeout(() => {
      if (!this.greeted) this.update({ status: "unavailable" });
    }, 6000);
  };
  private send(data: string | ArrayBuffer) {
    const dc = this.channel;
    if (!dc) return false;
    try {
      if (dc.readyState !== "open" || dc.bufferedAmount > 256 * 1024)
        throw Error();
      if (typeof data === "string") dc.send(data);
      else dc.send(data);
      return true;
    } catch {
      this.close();
      return false;
    }
  }
  private control(fields: Record<string, unknown>) {
    const frame = JSON.stringify({ v: 1, ...fields });
    if (new TextEncoder().encode(frame).length > MAX_CONTROL) return false;
    return this.send(frame);
  }
  private reply(type: Command, { id, attempt }: Key) {
    return this.control({ type, id, attempt });
  }
  private deadline(slot: Slot, delay = STALL) {
    clearTimeout(this.timers[slot]);
    this.timers[slot] = window.setTimeout(() => {
      const item = this.state[slot];
      if (item && running(item) && this.reply("timeout", item))
        this.fail(slot, reasons.timeout);
    }, delay);
  }
  private stop(slot: Slot) {
    clearTimeout(this.timers[slot]);
    if (slot === "outgoing") {
      clearTimeout(this.timers.pump);
      this.timers.pump = 0;
    } else this.input = undefined;
  }
  private fail(slot: Slot, problem: string) {
    const item = this.state[slot];
    if (!item || !running(item)) return;
    this.stop(slot);
    this.update({ [slot]: { ...item, phase: "failed", problem } });
  }
  offer(meta: Meta, data: ArrayBuffer) {
    if (
      this.state.status !== "ready" ||
      this.state.outgoing ||
      !readMeta({ ...meta }) ||
      meta.size !== data.byteLength
    )
      return false;
    this.output = new Uint8Array(data);
    this.sentFinish = false;
    return this.propose({
      id: crypto.randomUUID(),
      attempt: 1,
      meta,
      phase: "pending",
      bytes: 0,
    });
  }
  private propose(item: Transfer) {
    if (
      !this.control({
        type: "offer",
        id: item.id,
        attempt: item.attempt,
        ...item.meta,
      })
    ) {
      this.output = undefined;
      return false;
    }
    this.update({ outgoing: item });
    this.deadline("outgoing", OFFER_WAIT);
    return true;
  }
  retry() {
    const item = this.state.outgoing;
    if (
      !item ||
      item.phase !== "failed" ||
      !this.output ||
      item.attempt >= 255 ||
      this.state.status !== "ready"
    )
      return;
    this.propose({
      ...item,
      attempt: item.attempt + 1,
      phase: "pending",
      bytes: 0,
      problem: undefined,
    });
  }
  accept() {
    const item = this.state.incoming;
    if (!item || item.phase !== "pending" || this.state.status !== "ready")
      return;
    this.offset = 0;
    this.lastProgress = 0;
    try {
      this.input = new Uint8Array(item.meta.size);
    } catch {
      if (this.reply("cancel", item))
        this.fail("incoming", "Not enough memory. Clear a file and try again.");
      return;
    }
    if (!this.reply("accept", item)) return;
    this.update({ incoming: { ...item, phase: "moving" } });
    this.deadline("incoming");
  }
  cancel(slot: Slot) {
    const item = this.state[slot];
    if (!item || !running(item)) return;
    const decline = slot === "incoming" && item.phase === "pending";
    if (this.reply(decline ? "decline" : "cancel", item))
      this.fail(
        slot,
        decline
          ? "You declined this file."
          : item.phase === "checking" && slot === "outgoing"
            ? "Stopped waiting. Partner may already have the file."
            : "You canceled the transfer.",
      );
  }
  clear(slot: Slot) {
    if (running(this.state[slot])) return;
    if (slot === "outgoing") this.output = undefined;
    this.update({ [slot]: undefined, notice: undefined });
  }
  private receiveOffer(key: Key, m: Record<string, unknown>) {
    const meta = readMeta(m);
    if (!meta) {
      const oversize = typeof m.size === "number" && m.size > LIMIT;
      this.update({
        notice: oversize
          ? "File rejected. Limit is 16 MiB."
          : "Invalid file offer rejected.",
      });
      this.reply(oversize ? "limit" : "invalid", key);
      return;
    }
    const old = this.ledger.get(key.id);
    const identity = JSON.stringify(meta);
    if (
      this.state.outgoing?.id === key.id ||
      (old && old.identity !== identity)
    ) {
      this.reply("invalid", key);
      return;
    }
    if (old?.verified) {
      this.reply("verified", key);
      return;
    }
    if (old && old.attempt >= key.attempt) return;
    if (!old && this.ledger.size >= maxOperations) {
      this.reply("limit", key);
      this.update({
        notice: "Session file limit reached. Pair again to share more.",
      });
      return;
    }
    this.ledger.set(key.id, {
      identity,
      attempt: key.attempt,
      verified: false,
    });
    const prev = this.state.incoming;
    if (prev && prev.phase !== "failed") {
      if (prev.id !== key.id || prev.phase === "done") {
        this.reply("busy", key);
        return;
      }
      this.stop("incoming");
    }
    this.update({
      notice: undefined,
      incoming: { ...key, meta, phase: "pending", bytes: 0 },
    });
    this.deadline("incoming", OFFER_WAIT);
  }
  private receive = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (data instanceof ArrayBuffer) {
      if (this.state.status === "ready") this.readChunk(data);
      return;
    }
    if (
      typeof data !== "string" ||
      data.length > MAX_CONTROL ||
      new TextEncoder().encode(data).length > MAX_CONTROL
    )
      return;
    const now = performance.now();
    if (now - this.rateStart > 1000) {
      this.controls = 0;
      this.rateStart = now;
    }
    if (++this.controls > 80) {
      this.close();
      return;
    }
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (!m || m.v !== 1 || typeof m.type !== "string") return;
    if (m.type === "hello") {
      if (m.max !== LIMIT || m.chunk !== CHUNK || this.greeted) return;
      this.greeted = true;
      clearTimeout(this.timers.hello);
      if (this.sentHello) this.update({ status: "ready" });
      return;
    }
    if (this.state.status !== "ready" || !validKey(m)) return;
    const key = { id: m.id, attempt: m.attempt };
    if (m.type === "offer") {
      this.receiveOffer(key, m);
      return;
    }
    const { incoming, outgoing } = this.state;
    if (outgoing && matches(outgoing, key)) {
      if (m.type === "accept" && outgoing.phase === "pending") {
        // A fresh acceptance supersedes any earlier, unacknowledged finish.
        this.sentFinish = false;
        this.update({ outgoing: { ...outgoing, phase: "moving" } });
        this.deadline("outgoing");
        this.pump();
      } else if (
        m.type === "verified" &&
        this.sentFinish &&
        (outgoing.phase === "checking" || outgoing.phase === "pending")
      ) {
        this.stop("outgoing");
        this.output = undefined;
        this.update({
          outgoing: { ...outgoing, phase: "done", bytes: outgoing.meta.size },
        });
      } else if (Object.hasOwn(reasons, m.type)) {
        this.fail("outgoing", reasons[m.type as keyof typeof reasons]);
      }
    } else if (incoming && matches(incoming, key)) {
      if (m.type === "finish" && incoming.phase === "moving")
        void this.verify(incoming);
      else if (m.type === "cancel" || m.type === "timeout")
        this.fail("incoming", reasons[m.type]);
    }
  };
  private pump = () => {
    this.timers.pump = 0;
    const item = this.state.outgoing,
      dc = this.channel,
      data = this.output;
    if (!item || item.phase !== "moving" || !dc || !data) return;
    // Leave SCTP capacity and event-loop turns for text. A live call limits
    // bursts to one frame, with a longer pause under congestion.
    const call = this.callDelay(),
      budget = call ? CHUNK + HEADER : 96 * 1024;
    let pos = item.bytes;
    for (let i = 0; i < (call ? 1 : 4) && pos < data.length; i++) {
      if (dc.bufferedAmount + CHUNK + HEADER > budget) break;
      const frame = chunk(item, data, pos);
      if (!this.send(frame)) return;
      pos += frame.byteLength - HEADER;
    }
    if (pos !== item.bytes) {
      this.deadline("outgoing");
      if (pos === data.length) {
        if (!this.reply("finish", item)) return;
        this.sentFinish = true;
        this.update({ outgoing: { ...item, phase: "checking", bytes: pos } });
        return;
      }
      this.update({ outgoing: { ...item, bytes: pos } });
    }
    this.timers.pump = window.setTimeout(
      this.pump,
      call || (pos === item.bytes ? 24 : 10),
    );
  };
  private corrupt(item: Transfer) {
    if (this.reply("corrupt", item)) this.fail("incoming", reasons.corrupt);
  }
  private offset = 0;
  private readChunk(frame: ArrayBuffer) {
    const item = this.state.incoming;
    if (item?.phase !== "moving" || !this.input) return;
    const part = parseChunk(frame);
    if (!part) {
      this.corrupt(item);
      return;
    }
    if (!matches(item, part)) return;
    if (
      part.offset !== this.offset ||
      part.data.length !== Math.min(CHUNK, item.meta.size - this.offset)
    ) {
      this.corrupt(item);
      return;
    }
    this.input.set(part.data, this.offset);
    this.offset += part.data.length;
    this.deadline("incoming");
    const now = performance.now();
    if (now - this.lastProgress > 80 || this.offset === item.meta.size) {
      this.lastProgress = now;
      this.update({ incoming: { ...item, bytes: this.offset } });
    }
  }
  private async verify(item: Transfer) {
    const input = this.input;
    if (!input || this.offset !== item.meta.size) {
      this.corrupt(item);
      return;
    }
    const checking: Transfer = { ...item, phase: "checking" };
    this.update({ incoming: checking });
    this.deadline("incoming");
    try {
      const hash = await digest(input.buffer);
      if (this.state.incoming !== checking) return;
      if (hash !== item.meta.hash) {
        this.corrupt(item);
        return;
      }
      let file = new Blob([input.buffer], {
        type:
          item.meta.kind === "document"
            ? "application/octet-stream"
            : item.meta.mime,
      });
      if (
        (item.meta.kind === "photo" || item.meta.kind === "sticker") &&
        !(await previewable(file, item.meta.mime))
      ) {
        file = file.slice(0, file.size, "application/octet-stream");
      }
      if (this.state.incoming !== checking) return;
      this.ledger.get(item.id)!.verified = true;
      this.stop("incoming");
      this.update({ incoming: { ...checking, phase: "done", file } });
      this.reply("verified", item);
    } catch {
      if (this.state.incoming === checking) this.corrupt(item);
    }
  }
  close = () => {
    if (this.state.status === "closed") return;
    for (const name of ["incoming", "outgoing"] as const) this.stop(name);
    clearTimeout(this.timers.hello);
    this.output = undefined;
    this.ledger.clear();
    const dc = this.channel;
    this.channel = undefined;
    if (dc) {
      dc.removeEventListener("message", this.receive);
      dc.removeEventListener("open", this.open);
      dc.removeEventListener("error", this.close);
      dc.removeEventListener("close", this.close);
      dc.close();
    }
    this.state = { status: "closed" };
    this.listeners.forEach((cb) => cb());
    this.listeners.clear();
  };
}
