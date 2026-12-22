import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Phone,
  PhoneOff,
  Video,
  Send,
  Mic,
  MicOff,
  VideoOff,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { IconButton } from "../common";
import { useDuet, time } from "../model";
import { toast } from "sonner";
import { command, Suggestions, useGestures } from "../ui/Gestures";
import { Peer, type Signal } from "./peer";

type Message = {
  id: string;
  text: string;
  own: boolean;
  at: number;
  delivered?: boolean;
};
type Call = {
  stage: "asking" | "ringing" | "incoming" | "connected";
  video: boolean;
};
import { Pairing, type Phase } from "./Pairing";

// Optional features own their own channel and mount once per connected session.
const panels = import.meta.glob<{
  default: React.ComponentType<{ peer: Peer }>;
}>("./features/*/Panel.tsx", { eager: true });

function Stream({
  stream,
  local = false,
}: {
  stream: MediaStream;
  local?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, block] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    el.srcObject = stream;
    const play = () =>
      el
        .play()
        .then(() => block(false))
        .catch(() => block(true));
    play();
    stream.addEventListener("addtrack", play);
    return () => {
      stream.removeEventListener("addtrack", play);
      el.srcObject = null;
    };
  }, [stream]);
  return (
    <>
      <video
        aria-label={local ? "Self view" : "Partner stream"}
        ref={ref}
        autoPlay
        playsInline
        muted={local}
        className={
          local
            ? "absolute bottom-3 right-3 w-1/4 max-h-1/2 object-cover rounded-xl"
            : "w-full h-full object-contain"
        }
      />
      {blocked && (
        <button
          className="absolute left-4 top-4 bg-black/80 px-4 py-3 rounded-full"
          onClick={() => ref.current?.play().then(() => block(false))}
        >
          Tap to resume
        </button>
      )}
    </>
  );
}

export function Live() {
  const { back } = useDuet();
  const [phase, show] = useState<Phase>("start"),
    [out, output] = useState(""),
    [input, enter] = useState(""),
    [error, warn] = useState(""),
    [busy, working] = useState(false);
  const [items, list] = useState<Message[]>([]),
    [draft, write] = useState(""),
    [typing, type] = useState(false);
  const peer = useRef<Peer | null>(null),
    active = useRef(true),
    area = useRef<HTMLDivElement>(null),
    timer = useRef(0);
  const current = useRef<Call | null>(null);
  const [call, display] = useState<Call | null>(null),
    [local, preview] = useState<MediaStream>(),
    [mute, mic] = useState(false),
    [hidden, hide] = useState(false);
  function state(next: Call | null) {
    current.current = next;
    display(next);
  }
  function hangup(notify = true) {
    if (notify) peer.current?.send({ kind: "end" });
    peer.current?.stopMedia();
    state(null);
    preview(undefined);
    mic(false);
    hide(false);
  }
  function finish(why: string) {
    hangup(false);
    peer.current?.close();
    peer.current = null;
    output("");
    enter("");
    warn(why);
    type(false);
    show("ended");
  }
  useEffect(() => {
    active.current = true;
    function leave() {
      finish("Session ended.");
    }
    window.addEventListener("pagehide", leave);
    return () => {
      active.current = false;
      window.removeEventListener("pagehide", leave);
      window.clearTimeout(timer.current);
      peer.current?.close();
      peer.current = null;
    };
  }, []);
  useEffect(() => {
    if (!["waiting", "connecting"].includes(phase)) return;
    const t = setTimeout(
      () =>
        finish(
          "Connection timed out. Keep both pages open on the same Wi-Fi and try again.",
        ),
      phase === "waiting" ? 180000 : 30000,
    );
    return () => clearTimeout(t);
  }, [phase]);
  useEffect(() => {
    if (!call || call.stage === "connected") return;
    const t = setTimeout(() => {
      hangup();
      toast("Call timed out");
    }, 45000);
    return () => clearTimeout(t);
  }, [call]);
  useLayoutEffect(() => {
    const el = area.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, phase, call]);
  async function media(p: Peer, video: boolean, answering: boolean) {
    state({ stage: "asking", video });
    try {
      const stream = await p.startMedia(video);
      if (!stream || peer.current !== p || current.current?.stage !== "asking")
        return;
      preview(stream);
      for (const track of stream.getTracks())
        track.onended = () => {
          if (peer.current === p && current.current) hangup();
        };
      if (answering && !(await p.publishMedia())) return;
      if (!p.send(answering ? { kind: "accept" } : { kind: "ring", video }))
        throw Error();
      state({ stage: answering ? "connected" : "ringing", video });
    } catch {
      if (peer.current !== p || current.current?.stage !== "asking") return;
      hangup();
      toast.error("Call unavailable. Check microphone and camera permissions.");
    }
  }
  function receive(p: Peer, m: Signal) {
    if (peer.current !== p) return;
    switch (m.kind) {
      case "message":
        type(false);
        list((old) =>
          old.some((v) => v.id === m.id)
            ? old
            : [...old, { id: m.id, text: m.text, own: false, at: Date.now() }],
        );
        p.send({ kind: "ack", id: m.id });
        break;
      case "ack":
        list((old) =>
          old.map((v) =>
            v.own && v.id === m.id ? { ...v, delivered: true } : v,
          ),
        );
        break;
      case "typing":
        type(m.on);
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => type(false), 3000);
        break;
      case "ring":
        if (current.current) {
          hangup();
          toast("Both called at once. Try again.");
          return;
        }
        state({ stage: "incoming", video: m.video });
        break;
      case "accept":
        if (current.current?.stage === "ringing") {
          const pending = current.current;
          void p
            .publishMedia()
            .then((ok) => {
              if (ok && peer.current === p && current.current === pending)
                state({ ...pending, stage: "connected" });
            })
            .catch(() => {
              if (peer.current === p && current.current === pending) {
                hangup();
                toast.error("Unable to send media. Try again.");
              }
            });
        }
        break;
      case "end":
        hangup(false);
        break;
    }
  }
  async function connect(
    step: "invite" | "join" | "finish",
    codeInput = input,
  ) {
    if (busy) return;
    working(true);
    warn("");
    let p = peer.current;
    try {
      if (step === "finish" && p) {
        await p.finish(codeInput);
        if (peer.current === p && p.channel.readyState !== "open")
          show("connecting");
        enter("");
        output("");
        return;
      }
      const next: Peer = new Peer(
        () => {
          if (peer.current !== next) return;
          output("");
          enter("");
          warn("");
          show("open");
        },
        (why) => {
          if (peer.current === next) finish(why);
        },
        (m) => receive(next, m),
      );
      p = peer.current = next;
      const code =
        step === "invite" ? await next.invite() : await next.join(codeInput);
      if (peer.current !== p || p.channel.readyState === "open") return;
      output(code);
      enter("");
      show(step === "invite" ? "answer" : "waiting");
    } catch (e) {
      if (!active.current) return;
      if (step !== "finish") {
        p?.close();
        peer.current = null;
      }
      warn(
        e instanceof Error && /code|No direct Wi-Fi/.test(e.message)
          ? e.message
          : "Unable to pair. Check the code or try Chrome on HTTPS.",
      );
    } finally {
      working(false);
    }
  }
  const { fire, effect } = useGestures(
    phase === "open" && !call,
    phase === "open" ? peer.current?.pc : undefined,
  );
  function submit() {
    const text = draft.trim(),
      id = crypto.randomUUID();
    if (!text) return;
    const g = command(text);
    if (g) {
      if (fire(g)) {
        write("");
        peer.current?.send({ kind: "typing", on: false });
      }
      return;
    }
    if (!peer.current?.send({ kind: "message", text, id })) {
      toast("Message not sent. Try again.");
      return;
    }
    list((old) => [...old, { id, text, own: true, at: Date.now() }]);
    write("");
  }
  const connected = call?.stage === "connected";
  return (
    <section className="page" aria-label="Live chat">
      <header className="bar">
        <IconButton icon={ArrowLeft} label="Leave live chat" onClick={back} />
        <div className="flex-1 min-w-0">
          <h1>Live chat</h1>
          <p className="caption truncate" aria-live="polite">
            {phase === "open"
              ? typing
                ? "Typing…"
                : "Connected · Direct"
              : phase === "ended"
                ? "Disconnected"
                : "Two devices"}
          </p>
        </div>
        {phase === "open" && !call && (
          <>
            <IconButton
              label="Start live voice call"
              icon={Phone}
              onClick={() => void media(peer.current!, false, false)}
            />
            <IconButton
              label="Start live video call"
              icon={Video}
              onClick={() => void media(peer.current!, true, false)}
            />
          </>
        )}
      </header>
      {phase !== "open" ? (
        <Pairing
          {...{ phase, show, out, input, enter, busy, error, warn, connect }}
          restart={() => {
            finish("");
            list([]);
            write("");
            show("start");
          }}
        />
      ) : (
        <>
          {call && (
            <div className="flex flex-col items-center gap-3 bg-[#102f29] text-white p-3 overflow-auto shrink-0 max-h-[65%]">
              <b>
                {call.stage === "incoming"
                  ? "Incoming"
                  : call.stage === "asking"
                    ? "Allow access for"
                    : call.stage === "ringing"
                      ? "Calling ·"
                      : "Live"}{" "}
                {call.video ? "video" : "voice"} call
              </b>
              {connected && (
                <div
                  className={
                    call.video
                      ? "relative w-full h-[min(35dvh,320px)] bg-black rounded-xl overflow-hidden"
                      : "relative w-full h-8"
                  }
                >
                  <Stream stream={peer.current!.remote} />
                  {local && call.video && !hidden && (
                    <Stream stream={local} local />
                  )}
                </div>
              )}
              <div className="flex gap-4">
                {call.stage === "incoming" && (
                  <Button
                    onClick={() => void media(peer.current!, call.video, true)}
                  >
                    Answer
                  </Button>
                )}
                {connected && (
                  <IconButton
                    icon={mute ? MicOff : Mic}
                    label={mute ? "Unmute" : "Mute"}
                    onClick={() => {
                      local
                        ?.getAudioTracks()
                        .forEach((t) => (t.enabled = mute));
                      mic(!mute);
                    }}
                  />
                )}
                {connected && call.video && (
                  <IconButton
                    icon={hidden ? VideoOff : Video}
                    label={hidden ? "Camera on" : "Camera off"}
                    onClick={() => {
                      local
                        ?.getVideoTracks()
                        .forEach((t) => (t.enabled = hidden));
                      hide(!hidden);
                    }}
                  />
                )}
                <IconButton
                  icon={PhoneOff}
                  className="bg-red-700"
                  label={call.stage === "incoming" ? "Decline" : "End call"}
                  onClick={() => hangup()}
                />
              </div>
            </div>
          )}
          <div ref={area} className="scroll-pane px-4 gap-3 pt-4" role="log">
            <p className="caption text-center">
              Direct session · Leaving clears this chat
            </p>
            {items.map((m) => (
              <div
                key={m.id}
                className={
                  "bubble " + (m.own ? "own self-end" : "theirs self-start")
                }
              >
                <div className="body-text">{m.text}</div>
                <span className="meta">
                  {time(m.at)} {m.own && (m.delivered ? "Delivered" : "Sent")}
                </span>
              </div>
            ))}
          </div>
          {Object.entries(panels).map(([name, { default: Panel }]) => (
            <Panel key={name} peer={peer.current!} />
          ))}
          {effect}
          <Suggestions text={draft} choose={write} />
          <form
            className="composer-wrap composer"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="field">
              <Textarea
                aria-label="Live message"
                className="mx-3"
                rows={1}
                placeholder="Message"
                maxLength={4000}
                value={draft}
                onChange={(e) => {
                  write(e.target.value);
                  peer.current?.send({ kind: "typing", on: !!e.target.value });
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing &&
                    !e.shiftKey
                  ) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
            </div>
            <IconButton
              type="submit"
              label="Send live message"
              className="send"
              icon={Send}
              disabled={!draft.trim()}
            />
          </form>
        </>
      )}
    </section>
  );
}
