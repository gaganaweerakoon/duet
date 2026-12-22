import { Exchange } from "./features/media/exchange";
import { CallQuality } from "./features/media/quality";

// A one-use offer/answer exchange. Only WebRTC sees the media and messages.
// No ICE servers are contacted. Devices need a direct network path.
type Role = "offer" | "answer";
async function encode(sdp: string, role: Role, key: string) {
  const stream = new Blob([sdp])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  return (
    "Duet1." + role + "." + key + "." + btoa(String.fromCharCode(...bytes))
  );
}

async function decode(input: string, role: Role, expected?: string) {
  const [version, kind, key, payload, extra] = input
    .replace(/\s/g, "")
    .split(".");
  if (
    version !== "Duet1" ||
    kind !== role ||
    !payload ||
    extra !== undefined ||
    !key ||
    !/^[a-f0-9-]{36}$/.test(key) ||
    payload.length > 32000 ||
    (expected && key !== expected)
  )
    throw Error(
      "This code does not match. Copy the entire " +
        (expected ? "answer" : "invitation") +
        " and try again.",
    );
  try {
    const raw = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const reader = new Blob([raw])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"))
      .getReader();
    let text = "";
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.length > 64000) {
        void reader.cancel();
        throw Error();
      }
    }
    if (
      !text.startsWith("v=0") ||
      !text.includes("m=application") ||
      !text.includes("a=fingerprint:")
    )
      throw Error();
    return { sdp: text, key };
  } catch {
    throw Error("Incomplete connection code. Copy it again.");
  }
}

export type Signal =
  | { kind: "message"; id: string; text: string }
  | { kind: "ack"; id: string }
  | { kind: "typing"; on: boolean }
  | { kind: "ring"; video: boolean }
  | { kind: "accept" | "end" | "leave" };
export class Peer {
  readonly pc = new RTCPeerConnection({ iceServers: [] });
  readonly channel = this.pc.createDataChannel("duet-v1", {
    negotiated: true,
    id: 0,
    ordered: true,
  });
  readonly quality = new CallQuality();
  readonly transfers = new Exchange(this.pc, () => {
    const call = this.quality.snapshot();
    return !call.active ? 0 : call.constrained ? 400 : 100;
  });
  readonly remote = new MediaStream();
  private key = crypto.randomUUID() as string;
  private closed = false;
  private timer = 0;
  private mediaRequest = 0;
  private local?: MediaStream;
  constructor(
    open: () => void,
    end: (why: string) => void,
    receive: (m: Signal) => void,
  ) {
    this.pc.ontrack = (e) => this.remote.addTrack(e.track);
    this.channel.onopen = () => {
      if (!this.closed) open();
    };
    this.channel.onmessage = (e) => {
      if (typeof e.data !== "string" || e.data.length > 25000) return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!m || typeof m !== "object") return;
      if (m.kind === "leave") {
        finish("Partner left the chat.");
        return;
      }
      if (m.kind === "message" || m.kind === "ack") {
        if (typeof m.id !== "string" || !/^[-a-f0-9]{36}$/.test(m.id)) return;
        if (
          m.kind === "message" &&
          (typeof m.text !== "string" || !m.text.trim() || m.text.length > 4000)
        )
          return;
      } else if (m.kind === "typing") {
        if (typeof m.on !== "boolean") return;
      } else if (m.kind === "ring") {
        if (typeof m.video !== "boolean") return;
      } else if (m.kind !== "accept" && m.kind !== "end") return;
      receive(m);
    };
    const finish = (why: string) => {
      if (!this.closed) {
        this.close();
        end(why);
      }
    };
    this.channel.onclose = () => finish("Connection closed.");
    this.pc.onconnectionstatechange = () => {
      clearTimeout(this.timer);
      if (this.pc.connectionState === "failed")
        finish(
          "Could not reach the other device. Check Wi-Fi and try a new invite.",
        );
      if (this.pc.connectionState === "disconnected")
        this.timer = window.setTimeout(() => finish("Connection lost."), 9000);
    };
  }
  private async localCode(role: Role) {
    const pc = this.pc;
    await pc.setLocalDescription(
      role === "offer" ? await pc.createOffer() : await pc.createAnswer(),
    );
    if (pc.iceGatheringState !== "complete")
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timeout);
          pc.removeEventListener("icegatheringstatechange", check);
          resolve();
        };
        const check = () => {
          if (pc.iceGatheringState === "complete") done();
        };
        const timeout = setTimeout(done, 4500);
        pc.addEventListener("icegatheringstatechange", check);
        check();
      });
    if (!pc.localDescription?.sdp.includes("a=candidate:"))
      throw Error(
        "No direct Wi-Fi route available. Try another trusted network or a browser that supports WebRTC.",
      );
    return encode(pc.localDescription.sdp, role, this.key);
  }
  async invite() {
    this.pc.addTransceiver("audio", { direction: "sendrecv" });
    this.pc.addTransceiver("video", { direction: "sendrecv" });
    return this.localCode("offer");
  }
  async join(code: string) {
    const { sdp, key } = await decode(code, "offer");
    this.key = key;
    await this.pc.setRemoteDescription({ type: "offer", sdp });
    for (const t of this.pc.getTransceivers()) t.direction = "sendrecv";
    return this.localCode("answer");
  }
  async finish(code: string) {
    const { sdp } = await decode(code, "answer", this.key);
    await this.pc.setRemoteDescription({ type: "answer", sdp });
  }
  send(message: Signal) {
    if (
      this.channel.readyState !== "open" ||
      this.channel.bufferedAmount > 512000
    )
      return false;
    try {
      this.channel.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }
  async startMedia(video: boolean) {
    if (this.closed) return;
    this.stopMedia();
    const ticket = this.mediaRequest;
    this.quality.begin(video);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: video
          ? {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: "user",
              frameRate: { ideal: 24, max: 30 },
            }
          : false,
      });
    } catch (e) {
      // A denial from a dismissed prompt must not end a later call.
      if (ticket !== this.mediaRequest || this.closed) return;
      this.quality.stop();
      throw e;
    }
    if (ticket !== this.mediaRequest || this.closed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    if (
      !stream.getAudioTracks().some((t) => t.readyState === "live") ||
      (video && !stream.getVideoTracks().some((t) => t.readyState === "live"))
    ) {
      stream.getTracks().forEach((t) => t.stop());
      this.quality.stop();
      throw Error("Requested media device unavailable");
    }
    this.local = stream;
    return stream;
  }
  async publishMedia() {
    const stream = this.local;
    if (!stream || this.closed) throw Error();
    try {
      await Promise.all(
        stream.getTracks().map((t) => {
          const tr = this.pc
            .getTransceivers()
            .find((a) => a.receiver.track.kind === t.kind);
          if (!tr) throw Error();
          return tr.sender.replaceTrack(t);
        }),
      );
      if (this.local !== stream || this.closed) return false;
      const sender = this.pc
        .getSenders()
        .find((s) => s.track?.kind === "video");
      if (sender) this.quality.monitor(sender);
      return true;
    } catch (e) {
      if (this.local !== stream || this.closed) return false;
      this.stopMedia();
      throw e;
    }
  }
  stopMedia() {
    this.mediaRequest++;
    this.quality.stop();
    this.local?.getTracks().forEach((t) => t.stop());
    this.local = undefined;
    // Queue detachment even while replaceTrack(stream) is still pending.
    // Stop the actual devices synchronously, including when signaling closes.
    for (const t of this.pc.getTransceivers())
      void t.sender.replaceTrack(null).catch(() => {});
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.stopMedia();
    this.transfers.close();
    this.remote.getTracks().forEach((t) => {
      t.stop();
      this.remote.removeTrack(t);
    });
    this.send({ kind: "leave" });
    this.channel.close();
    this.pc.close();
  }
}
