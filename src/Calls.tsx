import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  SwitchCamera,
  Volume2,
  PhoneIncoming,
  ChevronDown,
  Maximize2,
  EllipsisVertical,
  Check,
  Bluetooth,
  Smartphone,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Face, IconButton, Page, Row, Drawer } from "./common";
import { useDuet, day, clock, picture, useSrc, time } from "./model";
import { callLevels } from "./media-calls/navigation";
import "./media-calls/calls.css";

export function Calls() {
  const { db, go } = useDuet();
  const entries = db.msgs.filter((m) => m.type === "call").reverse();
  return (
    <Page title="Calls">
      <div className="stack">
        <div className="surface">
          <Row title="Voice call" icon={Phone} onClick={() => go("call", {})} />
          <Row
            title="Video call"
            icon={Video}
            onClick={() => go("call", { video: true })}
          />
        </div>
        <div className="surface">
          <Row
            title="Try an incoming call"
            icon={PhoneIncoming}
            onClick={() => go("call", { incoming: true })}
          />
          <Row
            title="Try an incoming video call"
            icon={Video}
            onClick={() => go("call", { incoming: true, video: true })}
          />
        </div>
        <p className="caption">
          Simulated calls use sample images. Your camera and microphone stay
          off. Nobody is contacted.
        </p>
        <h3>Call history</h3>
        <div className="surface divide-y">
          {!entries.length && (
            <p className="p-4 text-muted-foreground">No calls yet</p>
          )}
          {entries.map((m) => (
            <Row
              key={m.id}
              title={m.text}
              sub={
                (m.own ? "Outgoing" : "Incoming") +
                " · " +
                day(m.at) +
                " · " +
                time(m.at)
              }
              icon={m.own ? ArrowUpRight : ArrowDownLeft}
              onClick={() => go("call", { video: /video/i.test(m.text) })}
            />
          ))}
        </div>
      </div>
    </Page>
  );
}

const modes = [
  { title: "Save data", detail: "Favors lower data use" },
  { title: "Adaptive", detail: "Balances detail and data use" },
  { title: "High", detail: "Favors picture detail" },
];
const routes = [
  { name: "Speaker", icon: Volume2 },
  { name: "Earpiece", icon: Smartphone },
  { name: "Bluetooth", icon: Bluetooth },
];
function Options({
  output,
  route,
}: {
  output: string;
  route: (r: string) => void;
}) {
  const { db, patch, back } = useDuet();
  return (
    <Drawer title="Call settings">
      <div className="mc-options px-1 pb-1">
        <p className="caption">
          Simulated controls. Audio stays on this device and video quality is
          illustrative.
        </p>
        <h3 className="mt-4 mb-2">Video quality</h3>
        <div className="flex gap-1">
          {modes.map(({ title }) => (
            <button
              key={title}
              aria-pressed={db.callQuality === title}
              className="mc-choice"
              onClick={() => patch(() => ({ callQuality: title }))}
            >
              {title}
            </button>
          ))}
        </div>
        <p className="caption mt-2" role="status">
          {modes.find((m) => m.title === db.callQuality)?.detail}
        </p>
        <label className="flex items-center justify-between gap-3 min-h-16 border-y my-3">
          <span className="text-sm font-medium">
            Mirror self-view only
            <span className="block text-xs text-muted-foreground">
              Front camera preview
            </span>
          </span>
          <Switch
            aria-label="Mirror self-view only"
            checked={db.mirrored}
            onCheckedChange={(mirrored) => patch(() => ({ mirrored }))}
          />
        </label>
        <h3>Audio output</h3>
        {routes.map(({ name, icon: Icon }) => (
          <button
            className="min-h-12 w-full flex items-center gap-3 text-sm aria-pressed:text-primary"
            key={name}
            aria-pressed={output === name}
            onClick={() => route(name)}
          >
            <Icon size={20} />
            {name}
            {output === name && <Check className="ml-auto" size={20} />}
          </button>
        ))}
        <Button className="w-full mt-2" onClick={back}>
          Done
        </Button>
      </div>
    </Drawer>
  );
}

export function Call({ onMini }: { onMini: (v: boolean) => void }) {
  const { db, view, home, send, call } = useDuet();
  const info = call!.value;
  const [stage, setStage] = useState<"incoming" | "calling" | "active">(
    info.incoming ? "incoming" : "calling",
  );
  const [video, cam] = useState(!!info.video);
  const [mute, mic] = useState(false);
  const [rear, flip] = useState(false);
  const [options, menu] = useState(false);
  const [mini, shrink] = useState(false);
  const [output, route] = useState("Speaker");
  const [seconds, tick] = useState(0);
  const src = useSrc(db.avatar);
  const [broken, fail] = useState(false);
  const started = useRef<number | null>(null);
  const usedVideo = useRef(!!info.video);
  const ended = useRef(false);
  const level = useRef(history.state?.level);
  const connected = stage === "active";
  const ringing = stage === "incoming";
  const OutputIcon = routes.find((r) => r.name === output)!.icon;
  const elapsed = () =>
    started.current === null
      ? 0
      : Math.floor((performance.now() - started.current) / 1000);
  function answer() {
    if (ended.current || started.current !== null) return;
    started.current = performance.now();
    setStage("active");
  }
  useEffect(() => {
    if (stage === "calling") {
      const key = setTimeout(answer, 1400);
      return () => clearTimeout(key);
    }
    if (connected) {
      const key = setInterval(() => tick(elapsed()), 250);
      return () => clearInterval(key);
    }
  }, [stage]);
  useLayoutEffect(() => {
    callLevels.set(call!, level.current);
    return () => {
      callLevels.delete(call!);
      onMini(false);
    };
  }, [call]);
  function log() {
    if (ended.current) return;
    ended.current = true;
    const kind = usedVideo.current ? "Video" : "Voice";
    const text =
      started.current !== null
        ? kind + " call · " + clock(elapsed())
        : (info.incoming ? "Declined" : "Canceled") +
          " " +
          kind.toLowerCase() +
          " call";
    send({ type: "call", text, own: !info.incoming, duration: elapsed() });
  }
  function end() {
    if (ended.current) return;
    log();
    home();
  }
  // A settings sheet uses a second entry at the same model level. Back
  // dismisses the sheet without also ending the call or popping the chat.
  function configure() {
    if (options || history.state?.duetCallSettings) return;
    history.pushState({ ...history.state, duetCallSettings: true }, "");
    menu(true);
  }
  const latestLog = useRef(log);
  latestLog.current = log;
  useEffect(() => {
    // Keep this listener mounted across provider renders. The provider can
    // synchronously change views during the very same popstate dispatch.
    function pop() {
      menu(!!history.state?.duetCallSettings);
    }
    window.addEventListener("popstate", pop, true);
    return () => {
      window.removeEventListener("popstate", pop, true);
      if ((history.state?.level ?? 0) < level.current) latestLog.current();
    };
  }, []);
  function minimize(value: boolean) {
    onMini(value);
    shrink(value);
  }
  if (view.name !== "call") return null;
  if (mini)
    return (
      <div className="minicall mc-mini">
        <button
          className="min-h-12 flex items-center gap-2 text-sm"
          aria-label="Return to call"
          onClick={() => minimize(false)}
        >
          <Face className="size-8" />
          <span className="text-left">
            <span className="block text-xs text-[#aaebc9]">Simulated</span>
            <span className="tabular-nums">
              {connected ? clock(seconds) : ringing ? "Incoming" : "Calling…"}
            </span>
          </span>
          {mute ? <MicOff size={16} /> : <Maximize2 size={16} />}
        </button>
        <IconButton
          icon={PhoneOff}
          label={ringing ? "Decline" : "End call"}
          className="mc-hangup"
          onClick={end}
        />
      </div>
    );
  const showVideo = video && connected && src && !broken;
  return (
    <section className="page call-page mc-call" aria-label="Simulated call">
      {showVideo && (
        <img
          className="absolute inset-0 size-full object-cover"
          src={src}
          alt={db.name}
          onError={() => fail(true)}
        />
      )}
      <header className="mc-callbar">
        <IconButton
          label="Minimize call"
          icon={ChevronDown}
          onClick={() => minimize(true)}
        />
        <div className="min-w-0 grow text-center">
          <h1>{showVideo ? db.name : "Duet"}</h1>
          <p className="text-[13px] tabular-nums">
            Simulated call{connected && " · " + clock(seconds)}
            {!ringing && " · " + (video ? db.callQuality : output)}
          </p>
        </div>
        <IconButton
          label="Call settings"
          icon={EllipsisVertical}
          onClick={configure}
        />
      </header>
      <div className="mc-stage">
        {!showVideo && (
          <div className="flex flex-col items-center text-center gap-3 max-w-full">
            <Face className="mc-face" />
            <h2 className="text-3xl max-w-full truncate px-4">{db.name}</h2>
            <p className="text-[#aaebc9]">
              {ringing
                ? video
                  ? "Incoming video call"
                  : "Incoming voice call"
                : !connected
                  ? "Calling…"
                  : video
                    ? "Partner preview unavailable"
                    : mute
                      ? "Microphone muted"
                      : "Voice call"}
            </p>
          </div>
        )}
        {video && connected && (
          <button
            className="mc-self"
            aria-label="Switch camera preview"
            onClick={() => flip(!rear)}
          >
            <img
              className="object-cover size-full"
              style={{
                transform: !rear && db.mirrored ? "scaleX(-1)" : "none",
              }}
              src={picture(rear ? "bay" : "him")}
              alt="Sample self-view"
            />
            <span className="absolute inset-x-0 bottom-0 bg-black/65 text-xs py-1">
              {rear ? "Rear" : "You · Demo"}
            </span>
          </button>
        )}
      </div>
      {ringing ? (
        <div className="mc-ring">
          <div>
            <IconButton
              icon={PhoneOff}
              label="Decline"
              className="mc-hangup"
              onClick={end}
            />
            Decline
          </div>
          <div>
            <IconButton
              icon={video ? Video : Phone}
              label="Answer"
              className="mc-answer"
              onClick={answer}
            />
            Answer
          </div>
        </div>
      ) : (
        <>
          {video && connected && (
            <div className="mc-route">
              <button onClick={configure} aria-label="Audio output">
                <OutputIcon size={16} />
                {output}
              </button>
            </div>
          )}
          <div className="mc-controls">
            <IconButton
              className={mute ? "on" : "control"}
              aria-pressed={mute}
              label={mute ? "Unmute" : "Mute"}
              icon={mute ? MicOff : Mic}
              onClick={() => mic(!mute)}
            />
            <IconButton
              className={video ? "control" : "on"}
              aria-pressed={video}
              label={video ? "Turn camera off" : "Turn camera on"}
              icon={video ? Video : VideoOff}
              onClick={() => {
                if (!video) usedVideo.current = true;
                cam(!video);
              }}
            />
            {video ? (
              <IconButton
                label="Switch camera"
                className="control"
                icon={SwitchCamera}
                onClick={() => flip(!rear)}
              />
            ) : (
              <IconButton
                label="Audio output"
                className="control"
                icon={OutputIcon}
                onClick={configure}
              />
            )}
            <IconButton
              label="End call"
              icon={PhoneOff}
              className="mc-hangup"
              onClick={end}
            />
          </div>
        </>
      )}
      {options && <Options output={output} route={route} />}
    </section>
  );
}
