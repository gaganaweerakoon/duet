import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/textarea";
import type { PairingProps } from "../Pairing";
import { Exchange, explain, inviteFormat } from "./exchange";
import { ShareCode } from "./ShareCode";

type Props = PairingProps & {
  mode: "create" | "join";
  stop: (reason?: string, manual?: boolean) => void;
};

export function QuickPairing(props: Props) {
  const { mode, phase, out, busy, error, stop } = props;
  const [exchange] = useState(() => new Exchange());
  const [invite, setInvite] = useState("");
  const [status, update] = useState(
    mode === "create" ? "Creating an invite…" : "",
  );
  const [seconds, count] = useState<number>();
  const [validation, invalid] = useState("");
  const started = useRef(false),
    forwarded = useRef(false);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  useLayoutEffect(() => {
    const leave = () => exchange.close();
    const offline = () =>
      latest.current.stop(
        "Network lost. Reconnect and start with a new invite.",
      );
    window.addEventListener("pagehide", leave);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("offline", offline);
      leave();
    };
  }, [exchange]);

  useEffect(() => {
    if (seconds === undefined) return;
    const timer = setInterval(() => {
      if (exchange.signal.aborted) return;
      if (!exchange.seconds)
        latest.current.stop("Invite expired. Create a new invite.");
      else count(exchange.seconds);
    }, 1000);
    return () => clearInterval(timer);
  }, [exchange, seconds !== undefined]);

  function fail(reason: unknown) {
    if (!exchange.signal.aborted) latest.current.stop(explain(reason));
  }
  async function join() {
    if (started.current) return;
    const value = invite.replace(/\s/g, "");
    if (!inviteFormat.test(value)) {
      invalid(
        "Paste the whole quick invite. For a Duet1 code, use manual pairing.",
      );
      return;
    }
    started.current = true;
    invalid("");
    update("Claiming this invite…");
    try {
      const offer = await exchange.join(value);
      if (exchange.signal.aborted) return;
      setInvite("");
      count(exchange.seconds);
      update("Preparing the direct connection…");
      await latest.current.connect("join", offer);
    } catch (reason) {
      fail(reason);
    }
  }

  // Live owns the peer and provides the generated description via 'out'.
  // Only forward it once, after the asynchronous connect step has settled.
  useEffect(() => {
    if (busy || exchange.signal.aborted) return;
    if (error) {
      latest.current.stop(error);
      return;
    }
    if (
      forwarded.current ||
      !out ||
      phase !== (mode === "create" ? "answer" : "waiting")
    )
      return;
    forwarded.current = true;
    async function forward() {
      if (mode === "create") {
        const value = await exchange.create(out);
        if (exchange.signal.aborted) return;
        setInvite(value);
        update("Waiting for someone to join…");
        count(exchange.seconds);
        const answer = await exchange.wait(update);
        if (exchange.signal.aborted) return;
        setInvite("");
        count(undefined);
        update("Connecting directly…");
        await latest.current.connect("finish", answer);
      } else {
        update("Returning connection details…");
        await exchange.answer(out);
        if (!exchange.signal.aborted)
          update("Waiting for a direct connection…");
      }
    }
    void forward().catch(fail);
  }, [busy, error, exchange, mode, out, phase]);

  return (
    <>
      <h2>{mode === "create" ? "Quick invite" : "Join a quick invite"}</h2>
      {mode === "create" && invite && (
        <>
          <p>
            Send this code privately to one person. On their device, choose Join
            quick invite. The first person to use it claims it.
          </p>
          <ShareCode quick value={invite} />
        </>
      )}
      {mode === "join" && !status && (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void join();
          }}
        >
          <label htmlFor="quick-invite">Quick invite code</label>
          <Textarea
            id="quick-invite"
            rows={2}
            maxLength={120}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={invite}
            onChange={(e) => {
              setInvite(e.target.value);
              invalid("");
            }}
            placeholder="Paste quick invite"
          />
          {validation && (
            <p role="alert" className="text-destructive">
              {validation}
            </p>
          )}
          <p className="caption">
            Join only if you trust the sender. Joining exchanges network details
            through this server.
          </p>
          <Button disabled={!invite.trim() || busy}>Join</Button>
        </form>
      )}
      {status && <p role="status">{status}</p>}
      {seconds !== undefined && (
        <p className="caption">
          Invite expires in {Math.floor(seconds / 60)}:
          {String(seconds % 60).padStart(2, "0")}. Keep both pages open.
        </p>
      )}
      <Button variant="secondary" onClick={() => stop()}>
        Cancel pairing
      </Button>
      <Button variant="outline" onClick={() => stop("", true)}>
        Use manual pairing
      </Button>
    </>
  );
}
