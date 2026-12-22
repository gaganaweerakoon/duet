import {
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  Phone,
  Video,
  PhoneOff,
  Mic,
  MicOff,
  VideoOff,
  SwitchCamera,
  Minimize2,
  Maximize2,
  X,
} from "lucide-react";
import { useDispatcher } from "./chat/schedule";
import { conversation, type Pair } from "./chat/model";
import { useReceipts } from "./chat/receipts";
import { Dialer, type Call } from "./chat/call";
import { Icon } from "./chat/ui";
import "./chat/chat.css";

function Stream({
  stream,
  own = false,
}: {
  stream: MediaStream;
  own?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [paused, pause] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    let mounted = true;
    el.srcObject = stream;
    const play = () =>
      el
        .play()
        .then(() => mounted && pause(false))
        .catch(() => mounted && pause(true));
    void play();
    stream.addEventListener("addtrack", play);
    return () => {
      mounted = false;
      stream.removeEventListener("addtrack", play);
      el.srcObject = null;
    };
  }, [stream]);
  return (
    <>
      <video
        aria-label={own ? "Self view" : "Partner stream"}
        ref={ref}
        playsInline
        autoPlay
        muted={own}
        className={own ? "dc-self" : "dc-partner"}
      />
      {paused && (
        <button
          className="dc-resume"
          onClick={() =>
            void ref.current
              ?.play()
              .then(() => pause(false))
              .catch(() => pause(true))
          }
        >
          Tap to play {own ? "preview" : "call"}
        </button>
      )}
    </>
  );
}
const labels = {
  incoming: "Incoming",
  permission: "Allow access for",
  ringing: "Calling ·",
  connecting: "Connecting ·",
  connected: "Live",
};
function Overlay({
  call,
  dialer,
  name,
}: {
  call: Call;
  dialer: Dialer;
  name: string;
}) {
  const el = useRef<HTMLDialogElement>(null);
  const [mini, minimize] = useState(false);
  const [seconds, tick] = useState(0);
  const stats = useSyncExternalStore(
    dialer.quality.subscribe,
    dialer.quality.snapshot,
  );
  const connected = call.stage === "connected",
    incoming = call.stage === "incoming";
  useLayoutEffect(() => {
    const dialog = el.current!;
    if (mini) dialog.show();
    else dialog.showModal();
    // Closing a chat sheet on an incoming ring also pops its history entry.
    // Only an established call should minimize on navigation.
    const back = () => {
      if (dialer.snapshot().call?.stage === "connected") minimize(true);
    };
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      dialog.close();
    };
  }, [mini]);
  useEffect(() => {
    const start = call.started;
    if (!start) return;
    const timer = setInterval(
      () => tick(Math.max(0, Math.floor((Date.now() - start) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, [call.started]);
  const elapsed =
    Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  return (
    <dialog
      ref={el}
      aria-label="Call"
      className={"dc-call " + (mini ? "dc-mini" : "")}
      onCancel={(e) => {
        e.preventDefault();
        minimize(true);
      }}
    >
      <header>
        <div>
          <b dir="auto">{name}</b>
          <div role="status">
            {labels[call.stage]} {call.video ? "video" : "voice"} call{" "}
            {connected && elapsed}
          </div>
        </div>
        <Icon
          label={mini ? "Return to call" : "Minimize call"}
          icon={mini ? Maximize2 : Minimize2}
          onClick={() => minimize(!mini)}
        />
      </header>
      <div className={"dc-stage " + (call.video ? "" : "dc-voice")}>
        {call.remote && <Stream stream={call.remote} />}
        {call.local && call.video && !call.hidden && (
          <Stream stream={call.local} own />
        )}
      </div>
      {!mini && (
        <p className="dc-stats">
          {call.notice ||
            [call.relay, call.video && stats.stats].filter(Boolean).join(" · ")}
        </p>
      )}
      <footer>
        {incoming && (
          <button className="dc-answer" onClick={() => dialer.answer()}>
            <Phone size={18} /> Answer
          </button>
        )}
        {connected && !mini && (
          <>
            <Icon
              icon={call.muted ? MicOff : Mic}
              label={call.muted ? "Unmute" : "Mute"}
              onClick={() => dialer.toggle(false)}
            />
            {call.video && (
              <>
                <Icon
                  icon={call.hidden ? VideoOff : Video}
                  label={call.hidden ? "Camera on" : "Camera off"}
                  onClick={() => dialer.toggle(true)}
                />
                <Icon
                  icon={SwitchCamera}
                  label="Switch camera"
                  disabled={call.switching || call.hidden}
                  onClick={() => void dialer.switchCamera()}
                />
              </>
            )}
          </>
        )}
        <button
          className="dc-hang"
          aria-label={incoming ? "Decline" : "End call"}
          onClick={() => dialer.end()}
        >
          <PhoneOff size={19} />
          {incoming && " Decline"}
        </button>
      </footer>
    </dialog>
  );
}
// Delivery belongs to the always-mounted controller, not chat visibility.
export function Calls({ pair }: { pair: Pair }) {
  const { list } = useMemo(() => conversation(pair.events), [pair.events]);
  useDispatcher(pair);
  useReceipts(pair, list, "delivered", true);
  const [dialer] = useState(() => new Dialer(pair));
  const { call, message } = useSyncExternalStore(
    dialer.subscribe,
    dialer.snapshot,
  );
  useEffect(() => {
    const leave = () => {
      if (dialer.snapshot().call) dialer.end();
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      dialer.dispose();
    };
  }, [dialer]);
  useEffect(() => dialer.update(pair), [pair, dialer]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(dialer.dismiss, 7500);
    return () => clearTimeout(timer);
  }, [message, dialer]);
  return (
    <>
      {!call && (
        <>
          <Icon
            label="Start voice call"
            icon={Phone}
            onClick={() => dialer.dial(false)}
          />
          <Icon
            label="Start video call"
            icon={Video}
            onClick={() => dialer.dial(true)}
          />
        </>
      )}
      {call &&
        createPortal(
          <Overlay
            key={call.id}
            call={call}
            dialer={dialer}
            name={pair.partner}
          />,
          document.body,
        )}
      {message &&
        createPortal(
          <div role="alert" className="dc-call-msg">
            {message}
            <Icon
              label="Dismiss call notice"
              icon={X}
              onClick={dialer.dismiss}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
