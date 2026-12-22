import { Copy } from "lucide-react";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { toast } from "sonner";

export type Phase =
  "start" | "join" | "answer" | "waiting" | "connecting" | "open" | "ended";

type Props = {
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
export function Pairing({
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
}: Props) {
  return (
    <div className="scroll-pane">
      <div className="stack">
        {phase === "start" && (
          <>
            <h2>Connect on Wi-Fi</h2>
            <p>
              Open Live chat on both devices on the same trusted Wi-Fi. One
              creates an invite. The other joins, then sends an answer code
              back.
            </p>
            <p className="caption">
              Share codes privately with someone you trust. They contain network
              details. Use test content. This session has no account
              verification or backup. Leaving or refreshing clears the
              conversation.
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
            <Textarea
              readOnly
              rows={3}
              aria-label="Your code"
              className="max-h-28 break-all"
              value={out}
              onFocus={(e) => e.target.select()}
            />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(out);
                  toast("Code copied");
                } catch {
                  toast("Select and copy the code above.");
                }
              }}
            >
              <Copy />
              Copy code
            </Button>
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
              spellCheck={false}
            />
            <Button disabled={!input.trim() || busy}>
              {phase === "answer" ? "Connect" : "Create answer"}
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {(busy || phase === "connecting" || phase === "waiting") && (
          <p role="status">Connecting…</p>
        )}
        {phase !== "start" && (
          <Button variant="secondary" disabled={busy} onClick={restart}>
            Start over
          </Button>
        )}
      </div>
    </div>
  );
}
