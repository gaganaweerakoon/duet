import { useState } from "react";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { QuickPairing } from "./connection/QuickPairing";
import { ShareCode } from "./connection/ShareCode";

export type Phase =
  "start" | "join" | "answer" | "waiting" | "connecting" | "open" | "ended";

export type PairingProps = {
  phase: Phase;
  show: (phase: Phase) => void;
  out: string;
  input: string;
  enter: (value: string) => void;
  busy: boolean;
  error: string;
  warn: (message: string) => void;
  connect: (step: "invite" | "join" | "finish", code?: string) => Promise<void>;
  restart: () => void;
};
export function Pairing(props: PairingProps) {
  const {
    phase,
    show,
    out,
    input,
    enter,
    busy,
    error,
    warn,
    connect,
    restart,
  } = props;
  const [mode, choose] = useState<"create" | "join" | "manual">();
  function stop(reason = "", manual = false) {
    choose(manual ? "manual" : undefined);
    restart();
    warn(reason);
  }
  if (mode && mode !== "manual" && phase !== "ended")
    return (
      <div className="scroll-pane">
        <div className="stack">
          <QuickPairing {...props} mode={mode} stop={stop} />
        </div>
      </div>
    );
  return (
    <div className="scroll-pane">
      <div className="stack">
        {phase === "start" && (
          <>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            {mode !== "manual" && (
              <>
                <h2>Connect on Wi-Fi</h2>
                <p>
                  Open Live chat on the same trusted Wi-Fi. A quick invite needs
                  one private code. Both pages must use the same Duet server.
                </p>
                <p className="caption">
                  The server briefly handles network details. Messages and calls
                  go directly between devices. There’s no account verification
                  or backup. Leaving clears this session.
                </p>

                <Button
                  disabled={busy}
                  onClick={() => {
                    warn("");
                    choose("create");
                    void connect("invite");
                  }}
                >
                  Create quick invite
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    warn("");
                    choose("join");
                  }}
                >
                  Join quick invite
                </Button>
              </>
            )}
            {mode === "manual" ? (
              <h2>Manual pairing</h2>
            ) : (
              <h3>Manual pairing</h3>
            )}
            <p className="caption">
              Without the service, exchange an invite and an answer yourself.
              Both codes contain network details. Share privately.
            </p>

            <Button disabled={busy} onClick={() => connect("invite")}>
              Create invite
            </Button>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => {
                warn("");
                show("join");
              }}
            >
              Join with code
            </Button>
            {mode === "manual" && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => stop()}
              >
                Back to pairing options
              </Button>
            )}
          </>
        )}
        {out && (
          <>
            <h2>
              {phase === "answer" ? "Send your invite" : "Send your answer"}
            </h2>
            <p>
              {phase === "answer"
                ? "On the other phone, choose Join with code and paste this invite."
                : "Paste this answer on the first phone and tap Connect. Keep this screen open."}
            </p>
            <ShareCode value={out} />
          </>
        )}
        {(phase === "join" || phase === "answer") && (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void connect(phase === "answer" ? "finish" : "join");
            }}
          >
            <label htmlFor="pair">
              {phase === "answer" ? "Answer code" : "Invite code"}
            </label>
            <Textarea
              id="pair"
              value={input}
              maxLength={33000}
              className="max-h-28 break-all"
              onChange={(e) => enter(e.target.value)}
              placeholder="Paste code here"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <Button disabled={!input.trim() || busy}>
              {phase === "answer" ? "Connect" : "Create answer"}
            </Button>
          </form>
        )}
        {error && phase !== "start" && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {(busy || phase === "connecting" || phase === "waiting") && (
          <p role="status">Connecting…</p>
        )}
        {phase !== "start" && (
          <Button variant="secondary" disabled={busy} onClick={() => stop()}>
            Start over
          </Button>
        )}
      </div>
    </div>
  );
}
