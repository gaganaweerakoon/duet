import { useState, useEffect } from "react";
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
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Face, IconButton, Page, Row, useTimer } from "./common";
import { useDuet, day, clock, picture, useSrc, time } from "./model";
import { cn } from "./lib/utils";
export function Calls() {
  const { db, go } = useDuet();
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
          <Row
            title="Try an incoming call"
            icon={PhoneIncoming}
            onClick={() => go("call", { incoming: true })}
          />
        </div>
        <h3>Call history</h3>
        <div className="surface divide-y">
          {db.msgs
            .filter((m) => m.type === "call")
            .reverse()
            .map((m) => (
              <Row
                title={m.text}
                sub={day(m.at) + " · " + time(m.at)}
                icon={m.text.includes("Video") ? Video : Phone}
                key={m.id}
                onClick={() => go("call", { video: m.text.includes("Video") })}
              />
            ))}
        </div>
        <p className="caption">
          These controls simulate a call. No one is contacted and neither your
          camera nor your mic is active.
        </p>
      </div>
    </Page>
  );
}
export function Call({ onMini }: { onMini: (v: boolean) => void }) {
  const { db, view, home, send, patch, call } = useDuet();
  const info = call!.value;
  const [stage, set] = useState(info.incoming ? "incoming" : "calling"),
    [video, cam] = useState(!!info.video),
    [mute, mic] = useState(false),
    [rear, flip] = useState(false),
    [options, menu] = useState(false),
    [mini, miniaturize] = useState(false),
    [output, route] = useState("Speaker");
  const src = useSrc(db.avatar);
  const connected = stage === "active";
  useEffect(() => {
    if (stage === "calling") {
      const t = setTimeout(() => set("active"), 1400);
      return () => clearTimeout(t);
    }
  }, [stage]);
  useEffect(() => () => onMini(false), []);
  const elapsed = useTimer(connected);
  function end() {
    const msg = connected
      ? (video ? "Video" : "Voice") + " call · " + clock(elapsed)
      : (stage === "incoming" ? "Missed" : "Canceled") + " call";
    send({ type: "call", text: msg, own: !info.incoming });
    onMini(false);
    home();
  }
  if (view.name !== "call") return null;
  if (mini)
    return (
      <div className="minicall">
        <button
          aria-label="Return to call"
          className="flex gap-2 items-center"
          onClick={() => {
            miniaturize(false);
            onMini(false);
          }}
        >
          <Face className="size-8" />
          {clock(elapsed)}
          <Maximize2 size={18} />
        </button>
        <IconButton
          icon={PhoneOff}
          label="End call"
          onClick={end}
          className="size-10 bg-red-700"
        />
      </div>
    );
  return (
    <section className="page call-page">
      {video && connected && (
        <img
          src={src}
          alt={db.name}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      <div className="relative flex items-center justify-between w-full p-2 bg-linear-to-b from-black/60 to-transparent">
        <IconButton
          label="Minimize call"
          icon={ChevronDown}
          onClick={() => {
            onMini(true);
            miniaturize(true);
          }}
        />
        <div className="text-center py-3 min-w-0">
          <b className="text-lg block truncate">
            {video && connected ? db.name : "Duet"}
          </b>
          <div className="text-[13px]">
            Simulated call
            {connected
              ? " · " +
                clock(elapsed) +
                " · " +
                (video ? db.callQuality : output)
              : ""}
          </div>
        </div>
        <IconButton
          label="Call settings"
          icon={EllipsisVertical}
          onClick={() => menu(true)}
        />
      </div>
      {(!video || !connected) && (
        <div className="flex flex-col grow justify-center items-center gap-4">
          <Face className="size-32" />
          <h2 className="text-3xl text-white break-all">{db.name}</h2>
          <p className="text-[#AAEBC9]">
            {stage === "incoming"
              ? "Incoming voice call"
              : stage === "calling"
                ? "Calling…"
                : mute
                  ? "Microphone muted"
                  : "Voice call"}
          </p>
        </div>
      )}
      {stage === "incoming" ? (
        <div className="flex justify-around mb-20 items-center">
          <div className="grid gap-3 justify-items-center">
            <IconButton
              label="Decline"
              className="size-18 bg-red-700"
              onClick={end}
              icon={PhoneOff}
            />
            Decline
          </div>
          <div className="grid gap-3 justify-items-center">
            <IconButton
              label="Answer"
              className="size-18 bg-[#AAEBC9] text-[#102F29]"
              onClick={() => set("active")}
              icon={Phone}
            />
            Answer
          </div>
        </div>
      ) : (
        <>
          {video && connected && (
            <button
              aria-label="Switch camera preview"
              onClick={() => flip(!rear)}
              className="self-end relative mt-auto mr-5 mb-5 rounded-2xl overflow-hidden ring-1 ring-white/80"
            >
              <img
                className={cn(
                  "object-cover w-[105px] h-[145px]",
                  !rear && db.mirrored && "-scale-x-100",
                )}
                src={picture(rear ? "bay" : "him")}
                alt="Sample self-view"
              />
              <span className="absolute inset-x-0 bottom-0 p-1 text-xs bg-black/45">
                {rear ? "Rear" : "You · Demo"}
              </span>
            </button>
          )}
          <div className="relative bg-[#102F29] p-3 flex justify-around rounded-full m-3">
            <IconButton
              className={mute ? "on" : "control"}
              label={mute ? "Unmute" : "Mute"}
              icon={mute ? MicOff : Mic}
              onClick={() => mic(!mute)}
            />
            <IconButton
              className="control"
              label={video ? "Turn camera off" : "Turn camera on"}
              icon={video ? Video : VideoOff}
              onClick={() => cam(!video)}
            />
            {video ? (
              <IconButton
                className="control"
                label="Switch camera"
                icon={SwitchCamera}
                onClick={() => flip(!rear)}
              />
            ) : (
              <IconButton
                className="control"
                label="Audio output"
                icon={output === "Bluetooth" ? Bluetooth : Volume2}
                onClick={() => menu(true)}
              />
            )}
            <IconButton
              className="bg-[#c13730] hover:bg-red-700 hover:text-white"
              icon={PhoneOff}
              label="End call"
              onClick={end}
            />
          </div>
        </>
      )}
      {options && (
        <section className="absolute bottom-0 bg-card text-foreground rounded-t-drawer p-5 w-full grid gap-3 max-h-full overflow-auto">
          <h2>Call settings</h2>
          <h3>Video quality</h3>
          <div className="flex flex-wrap gap-2">
            {["Save data", "Adaptive", "High"].map((q) => (
              <Button
                variant={db.callQuality === q ? "default" : "secondary"}
                key={q}
                onClick={() => patch({ callQuality: q })}
              >
                {q}
              </Button>
            ))}
          </div>
          <div className="flex justify-between items-center py-2">
            Mirror self-view only
            <Switch
              aria-label="Mirror self-view only"
              checked={db.mirrored}
              onCheckedChange={(v) => patch({ mirrored: v })}
            />
          </div>
          <h3>Audio output</h3>
          {["Speaker", "Earpiece", "Bluetooth"].map((r) => (
            <button
              key={r}
              className="flex justify-between py-2"
              onClick={() => route(r)}
            >
              {r}
              {r === output && <Check size={20} />}
            </button>
          ))}
          <Button onClick={() => menu(false)}>Done</Button>
        </section>
      )}
    </section>
  );
}
