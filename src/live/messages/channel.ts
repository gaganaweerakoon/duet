import type { Peer } from "../peer";
import { CHANNEL, decode, encode, uid, type Frame } from "./protocol";

export type Mode = "checking" | "basic" | "ready";
export function openChannel(
  peer: Peer,
  receive: (f: Frame) => void,
  mode: (m: Mode) => void,
  wake: () => void,
) {
  const id = uid();
  const events = new AbortController();
  const options = { signal: events.signal };
  let remote = "";
  let ready = false;
  let channel: RTCDataChannel | undefined;
  let helloTimer = 0;
  let timeout = 0;
  function send(f: Frame) {
    if (
      !channel ||
      channel.readyState !== "open" ||
      channel.bufferedAmount > 256_000 ||
      (!ready && f.kind !== "hello")
    )
      return false;
    const raw = encode(f);
    if (!raw) return false;
    try {
      channel.send(raw);
      return true;
    } catch {
      return false;
    }
  }
  function stopHandshake() {
    clearTimeout(timeout);
    clearInterval(helloTimer);
  }
  function fallback() {
    stopHandshake();
    ready = false;
    mode("basic");
  }
  function hello() {
    send({ kind: "hello", id, echo: remote || undefined });
  }
  function start() {
    if (ready || helloTimer) return;
    hello();
    helloTimer = window.setInterval(hello, 400);
  }
  function message(event: MessageEvent) {
    const f = decode(event.data);
    if (!f) return;
    if (f.kind === "hello") {
      if (
        f.id === id ||
        (remote && f.id !== remote) ||
        (f.echo && f.echo !== id)
      )
        return;
      remote = f.id;
      if (!ready || !f.echo) hello();
      if (!ready && f.echo === id) {
        stopHandshake();
        ready = true;
        mode("ready");
      }
    } else if (ready) receive(f);
  }
  try {
    channel = peer.pc.createDataChannel(CHANNEL, {
      negotiated: true,
      ordered: true,
      id: 2,
    });
    channel.bufferedAmountLowThreshold = 64_000;
    channel.addEventListener("open", start, options);
    channel.addEventListener("message", message, options);
    channel.addEventListener("close", fallback, options);
    channel.addEventListener("bufferedamountlow", wake, options);
    if (channel.readyState === "open") start();
  } catch {
    fallback();
  }
  peer.pc.addEventListener("connectionstatechange", wake, options);
  window.addEventListener("online", wake, options);
  window.addEventListener("offline", wake, options);
  document.addEventListener("visibilitychange", wake, options);
  return {
    send,
    opened() {
      if (!ready) timeout = window.setTimeout(fallback, 2000);
    },
    close() {
      events.abort();
      stopHandshake();
      channel?.close();
    },
  };
}
