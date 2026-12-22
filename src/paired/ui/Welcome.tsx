import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Link2,
  LockKeyhole,
  RefreshCw,
  Share2,
  WifiOff,
} from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { Session } from "./contract";
import { cleanName, explain, extractInvite } from "./invitations";

export function Brand() {
  return (
    <picture className="d-brand">
      <img className="d-on-light" src="/brand/lockup-primary.svg" alt="Duet" />
      <img className="d-on-dark" src="/brand/lockup-reverse.svg" alt="Duet" />
    </picture>
  );
}

export function Frame({
  children,
  back,
}: {
  children: ReactNode;
  back?: () => void;
}) {
  return (
    <main className="d-welcome">
      <div className="d-brandbar">
        {back && (
          <button
            type="button"
            aria-label="Back"
            className="d-icon"
            onClick={back}
          >
            <ArrowLeft />
          </button>
        )}
        <Brand />
      </div>
      <section className="d-stage">{children}</section>
    </main>
  );
}

function Bloom() {
  return (
    <div className="d-bloom" aria-hidden="true">
      <svg viewBox="0 0 260 132" fill="none">
        <defs>
          <g id="duet-bloom">
            <path
              fill="#ff97b9"
              d="M0-8C6-22 20-9 9-2C24 0 17 18 5 9C5 24-14 18-8 5C-23 7-17-13-6-7Q-3-4 0-8"
            />
            <circle r="4.6" fill="#ffe096" />
          </g>
          <path
            id="duet-star"
            fill="#e7a323"
            d="M0-15Q2-1 12 0Q2 2 0 15Q-2 2-12 0Q-2-1 0-15"
          />
        </defs>
        <circle cx="130" cy="66" r="60" fill="var(--outgoing)" />
        <use href="#duet-bloom" transform="translate(65 94) rotate(19)" />
        <use
          href="#duet-bloom"
          transform="translate(190 30) rotate(-14) scale(.85)"
        />
        <use href="#duet-star" transform="translate(50 40)" />
        <use href="#duet-star" transform="translate(207 90) scale(.82)" />
        <use href="#duet-star" transform="translate(29 69) scale(.44)" />
        <circle cx="225" cy="61" r="3" fill="#ff97b9" />
      </svg>
      <img src="/brand/symbol-primary.svg" alt="" />
    </div>
  );
}

function Info({ children }: { children: ReactNode }) {
  return (
    <p className="d-hint">
      <LockKeyhole size={16} />
      {children}
    </p>
  );
}

export function Waiting({
  pair,
  cancel,
  disabled,
}: {
  pair: Session;
  cancel: () => void;
  disabled: boolean;
}) {
  const [feedback, report] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const [now, setNow] = useState(() => pair.now());
  useEffect(() => {
    const tick = () => setNow(pair.now());
    const interval = window.setInterval(tick, 1000);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(interval);
      window.removeEventListener("pageshow", tick);
    };
  }, [pair.now]);
  const left = pair.inviteExpires
    ? Math.min(300, Math.ceil((pair.inviteExpires - now) / 1000))
    : undefined;
  const expired = left !== undefined && left <= 0;
  if (!pair.invite)
    return (
      <>
        <h1>Connecting your phones</h1>
        <p role="status">Waiting for the server to confirm. Keep Duet open.</p>
        <Button variant="outline" onClick={cancel} disabled={disabled}>
          Cancel pairing
        </Button>
      </>
    );
  async function copy() {
    try {
      await navigator.clipboard.writeText(pair.invite);
      report("Invitation copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      report("Select the invitation and copy it manually.");
    }
  }
  async function share() {
    try {
      await navigator.share({
        title: "Pair with me on Duet",
        url:
          location.origin +
          location.pathname +
          "#invite=" +
          encodeURIComponent(pair.invite),
      });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        report("Sharing is unavailable. Copy the invitation instead.");
    }
  }
  return (
    <>
      <h1>{expired ? "Invitation expired" : "Waiting for your partner"}</h1>
      <p>
        {expired
          ? "Start again to get a fresh invitation."
          : "Send this one-time invitation privately. Your partner can open the link or paste the code in Duet."}
      </p>
      {!expired && pair.invite && (
        <>
          <textarea
            readOnly
            aria-label="Invitation code"
            className="d-code"
            rows={4}
            ref={field}
            value={pair.invite}
            autoComplete="off"
            spellCheck={false}
            onFocus={(e) => e.target.select()}
            onClick={(e) => e.currentTarget.select()}
          />
          {left !== undefined && (
            <p className="d-caption" role="timer">
              Expires in {Math.floor(left / 60)}:
              {String(left % 60).padStart(2, "0")}
            </p>
          )}
          <Button onClick={copy} disabled={disabled}>
            <Copy />
            Copy invitation
          </Button>
          {typeof navigator.share === "function" && (
            <Button variant="outline" onClick={share} disabled={disabled}>
              <Share2 />
              Share link
            </Button>
          )}
          <div role="status">{feedback}</div>
        </>
      )}
      <Button disabled={disabled} variant="ghost" onClick={cancel}>
        {expired ? "Start again" : "Cancel invitation"}
      </Button>
    </>
  );
}

export function Welcome({
  pair,
  invitation,
  clear,
}: {
  pair?: Session;
  invitation?: string;
  clear: () => void;
}) {
  const [name, setName] = useState(pair?.name ?? "");
  const [code, setCode] = useState("");
  const [step, show] = useState<"start" | "join" | "confirm">("start");
  const [error, warn] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const sending = !!pair?.busy || submitting;
  const waiting = pair?.status === "waiting";
  const valid = cleanName(name);
  const unavailable = !pair;
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  useEffect(() => {
    if (invitation === undefined || waiting) return;
    setCode(invitation);
    show(invitation ? "confirm" : "join");
    warn(
      invitation ? "" : "Invalid link. Ask your partner for a new invitation.",
    );
    clear();
  }, [invitation, waiting, clear]);
  const reset = useCallback(() => {
    warn("");
    show("start");
    setCode("");
  }, []);
  const inReview = step !== "start" && !waiting;
  useLayoutEffect(() => {
    if (!inReview) return;
    // This marker contains no invitation, name or URL fragment. Popping it
    // forgets the code even if the browser subsequently goes forward.
    history.pushState({ duetReview: true }, "", location.pathname);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.repeat && !pending.current) history.back();
    };
    window.addEventListener("popstate", reset);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("popstate", reset);
      window.removeEventListener("keydown", escape);
      if (history.state?.duetReview)
        history.replaceState(null, "", location.pathname);
    };
  }, [inReview, reset]);
  useEffect(() => {
    if (waiting) reset();
  }, [waiting, reset]);
  function back() {
    if (inReview && history.state?.duetReview) history.back();
    else reset();
  }
  useLayoutEffect(() => {
    const heading = document.querySelector<HTMLElement>(".d-welcome h1");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    const pane = heading.closest(".d-welcome");
    if (pane) pane.scrollTop = 0;
  }, [step, pair?.status, pair?.unpairPending]);
  useEffect(() => {
    if (error || pair?.error)
      document
        .querySelector(".d-welcome [role=alert]")
        ?.scrollIntoView({ block: "nearest" });
  }, [error, pair?.error]);
  async function act(action: () => Promise<void>) {
    if (pending.current || sending) return;
    pending.current = true;
    warn("");
    setSubmitting(true);
    try {
      await action();
    } catch (e) {
      warn(explain(e));
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }
  const errorText = error || (pair?.error && explain(pair.error));
  if (pair?.status === "loading")
    return (
      <Frame>
        <p role="status">Opening Duet…</p>
        {errorText && <p role="alert">{errorText}</p>}
      </Frame>
    );
  if (pair?.unpairPending)
    return (
      <Frame>
        <h1>Waiting to disconnect</h1>
        <p>
          Keep Duet open while you reconnect. Access ends when the server
          confirms.
        </p>
        {/could not save|storage|quota/i.test(pair.error) && (
          <p role="alert">
            This device couldn’t save your request. Keep this page open until
            Duet confirms the pairing has ended.
          </p>
        )}
        <Button
          disabled={sending || offline}
          onClick={() => act(() => pair.unpair())}
        >
          Retry
        </Button>
      </Frame>
    );
  return (
    <Frame back={!waiting && step !== "start" && !sending ? back : undefined}>
      {waiting ? (
        <Waiting
          pair={pair}
          cancel={() =>
            act(async () => {
              await pair.unpair();
              back();
            })
          }
          disabled={sending}
        />
      ) : (
        <>
          {step === "start" && <Bloom />}
          <h1>
            {step === "start" ? (
              <>
                Just the <em>two</em> of you
              </>
            ) : step === "confirm" ? (
              "Join this invitation?"
            ) : (
              "Have an invitation?"
            )}
          </h1>
          <p>
            {step === "start"
              ? "One shared space for messages, notes and music."
              : step === "confirm"
                ? "Only join if you trust the person who sent this invitation. Your name will be shared with them."
                : "Paste the code or link your partner sent you."}
          </p>
          <form
            className="d-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!pair || sending || offline || !valid) return;
              if (step === "join") {
                const value = extractInvite(code);
                if (!value) {
                  warn("Paste a complete code or a Duet invitation link.");
                  return;
                }
                setCode(value);
                warn("");
                show("confirm");
                return;
              }
              void act(() =>
                step === "confirm"
                  ? pair.join(valid, code)
                  : pair.create(valid),
              );
            }}
          >
            <label htmlFor="duet-name">Your name</label>
            <Input
              id="duet-name"
              placeholder="How they know you"
              value={name}
              maxLength={80}
              autoComplete="given-name"
              autoCapitalize="words"
              dir="auto"
              disabled={sending}
              onChange={(e) => setName(e.target.value)}
            />
            {step === "join" && (
              <>
                <label htmlFor="duet-invite">Invitation</label>
                <Input
                  id="duet-invite"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder="Code or link"
                  maxLength={1024}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </>
            )}
            <Button
              type="submit"
              disabled={
                unavailable ||
                sending ||
                offline ||
                !valid ||
                (step === "join" && !code.trim())
              }
            >
              {sending
                ? "Please wait…"
                : step === "start"
                  ? "Create invitation"
                  : step === "join"
                    ? "Review invitation"
                    : "Confirm and join"}
              <ArrowRight />
            </Button>
            {step === "start" ? (
              <Button
                type="button"
                variant="outline"
                disabled={sending}
                onClick={() => {
                  show("join");
                  warn("");
                }}
              >
                <Link2 />
                Join with an invitation
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                disabled={sending}
                onClick={back}
              >
                Cancel
              </Button>
            )}
          </form>
          {step === "start" && (
            <Info>
              The first person with your code can join. Share it privately.
            </Info>
          )}
        </>
      )}
      {offline && (
        <p role="status" className="d-hint">
          <WifiOff size={18} />
          You’re offline. Reconnect to continue.
        </p>
      )}
      {unavailable ? (
        <p role="alert">Pairing is unavailable in this build.</p>
      ) : (
        errorText && <p role="alert">{errorText}</p>
      )}
      {(unavailable || errorText) && (
        <Button
          variant="secondary"
          disabled={sending || offline}
          onClick={() => location.reload()}
        >
          <RefreshCw />
          Retry connection
        </Button>
      )}
    </Frame>
  );
}

export function Verify({
  pair,
  confirm,
  decline,
}: {
  pair: Session;
  confirm: () => void;
  decline: () => void;
}) {
  return (
    <Frame>
      <img className="d-symbol" src="/brand/symbol-primary.svg" alt="" />
      <h1>Verify your phones</h1>
      <p>
        Compare this code with <bdi>{pair.partner}</bdi> in person or on a
        trusted call. Confirm on both phones before chatting.
      </p>
      <div className="d-safety">
        Safety code<strong>{pair.verification}</strong>
      </div>
      <Info>If the codes differ, end the pairing and start again.</Info>
      <Button onClick={confirm}>
        <Check />
        The codes match
      </Button>
      <Button variant="ghost" onClick={decline}>
        End pairing
      </Button>
    </Frame>
  );
}
