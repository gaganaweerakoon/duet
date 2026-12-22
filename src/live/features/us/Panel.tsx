import { useEffect, useReducer, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Heart,
  HeartHandshake,
  Headphones,
  ListChecks,
  Mail,
  Pencil,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { IconButton, Row } from "../../../common";
import { moods } from "../../../model";
import type { Peer } from "../../peer";
import { gifts, textLimit, type Collection } from "./state";
import { Session } from "./session";
import { Drawing } from "./Drawing";
import { Listening } from "./Listening";

const pages = {
  home: "Live activities",
  notes: "Love notes",
  plans: "Bucket list",
  drawing: "Draw together",
  music: "Listen together",
  storage: "Saved snapshot",
};
type Tab = keyof typeof pages;

export default function Panel({ peer }: { peer: Peer }) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [session, setSession] = useState<Session>();
  useEffect(() => {
    try {
      const link = new Session(peer, refresh);
      setSession(link);
      return () => link.dispose();
    } catch {
      setSession(undefined);
    }
  }, [peer]);
  if (!session)
    return (
      <p className="caption px-4">
        Live activities unavailable on this device.
      </p>
    );
  return <Activities session={session} />;
}

function Activities({ session: s }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const entry = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Keep Live mounted on browser Back. Preserve the router's current level.
  useEffect(() => {
    if (!open) return;
    const marker = crypto.randomUUID();
    history.pushState({ ...history.state, usSheet: marker }, "");
    const dismiss = () => setOpen(false);
    window.addEventListener("popstate", dismiss);
    return () => {
      window.removeEventListener("popstate", dismiss);
      if (s.proposal?.state === "offering") s.cancelRestore();
      if (history.state?.usSheet === marker) history.back();
      entry.current?.focus({ preventScroll: true });
    };
  }, [open, s]);
  useEffect(() => {
    if (open) title.current?.focus({ preventScroll: true });
  }, [open, tab]);
  const gift = s.data.lastGift;
  const status =
    s.phase === "unsupported"
      ? "Partner support unavailable"
      : s.phase === "connecting"
        ? "Checking support…"
        : !s.ready
          ? "Disconnected"
          : s.proposal
            ? "Restore request"
            : s.stalled
              ? "Retry needed"
              : s.pending
                ? s.pending + " pending"
                : gift?.side === s.remote
                  ? gift.value
                  : "";
  return (
    <>
      <button
        ref={entry}
        className="flex gap-2 items-center px-4 min-h-12 shrink-0 text-primary font-medium"
        aria-label="Live activities"
        aria-haspopup="dialog"
        onClick={() => {
          setTab("home");
          setOpen(true);
        }}
      >
        <Heart size={19} />
        Live activities
        <span className="truncate caption" aria-live="polite">
          {status}
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        {open && (
          <SheetContent
            side="bottom"
            aria-describedby={undefined}
            showCloseButton={false}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              title.current?.focus();
            }}
            onCloseAutoFocus={(e) => e.preventDefault()}
            className="drawer experiences bg-card text-card-foreground rounded-t-drawer gap-0 border-none overflow-y-auto max-h-[calc(var(--app-height)-16px)]"
          >
            <SheetHeader className="sticky top-0 shrink-0 z-10 bg-card flex-row gap-2 items-center px-2 py-1">
              {tab !== "home" && (
                <IconButton
                  icon={ArrowLeft}
                  label="Back to activities"
                  onClick={() => setTab("home")}
                />
              )}
              <SheetTitle
                tabIndex={-1}
                ref={title}
                className="text-xl grow pl-2"
              >
                {pages[tab]}
              </SheetTitle>
              <IconButton
                icon={X}
                label="Close activities"
                onClick={() => setOpen(false)}
              />
            </SheetHeader>
            <div className="drawer-body shrink-0 px-4 pb-4 grid gap-3">
              {!s.ready && (
                <p role="status" className="caption">
                  {s.phase === "connecting"
                    ? "Checking for a compatible partner…"
                    : s.phase === "unsupported"
                      ? "Your partner hasn’t enabled compatible activities. Text and calls still work."
                      : "The shared activity channel closed."}
                </p>
              )}
              {s.notice && (
                <p role="status" className="text-sm wrap-anywhere">
                  {s.notice}
                </p>
              )}
              {!!s.pending && (
                <p role="status" className="caption">
                  {s.pending} pending ·{" "}
                  {s.stalled ? "No confirmation yet" : "Waiting for partner"}
                </p>
              )}
              {(s.stalled || s.phase === "unsupported") && (
                <Button variant="secondary" onClick={() => s.retry()}>
                  Retry activities
                </Button>
              )}
              {s.proposal && (
                <div className="grid gap-2 rounded-2xl bg-muted p-3">
                  {s.proposal.state === "incoming" ? (
                    <>
                      <p>
                        Replace both sets of moods, notes, plans and drawings
                        with the partner’s saved snapshot? Accept only if you
                        trust this person.
                      </p>
                      <Button onClick={() => s.accept()}>Accept restore</Button>
                      <Button
                        variant="outline"
                        onClick={() => s.cancelRestore()}
                      >
                        Decline restore
                      </Button>
                    </>
                  ) : s.proposal.state === "offering" ? (
                    <>
                      <p>
                        Waiting for your partner’s consent. No snapshot content
                        sent yet.
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => s.cancelRestore()}
                      >
                        Cancel restore
                      </Button>
                    </>
                  ) : (
                    <p>Waiting for the snapshot…</p>
                  )}
                </div>
              )}
              {s.ready && (
                <fieldset disabled={s.busy} className="grid min-w-0 gap-3">
                  {tab === "home" && <Home session={s} navigate={setTab} />}
                  {(tab === "plans" || tab === "notes") && (
                    <Entries session={s} list={tab} key={tab} />
                  )}
                  {tab === "drawing" && (
                    <Drawing key={s.data.board} session={s} />
                  )}
                  {tab === "music" && <Listening session={s} />}
                  {tab === "storage" && <Storage session={s} />}
                </fieldset>
              )}
              {(!s.ready || tab === "storage") && (
                <Button variant="outline" onClick={() => s.forget()}>
                  Clear local snapshot
                </Button>
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}

function Home({
  session: s,
  navigate,
}: {
  session: Session;
  navigate: (tab: Tab) => void;
}) {
  const { mood, lastGift, notes, plans, lines, music } = s.data;
  const [choosing, choose] = useState(false);
  const [gift, setGift] = useState<(typeof gifts)[number]>();
  const [buzz, toggle] = useState(s.vibrate);
  return (
    <>
      <div className="us-mood bg-outgoing rounded-3xl">
        <p className="caption">Partner’s mood</p>
        <h2>{mood[s.remote] || "No mood yet"}</h2>
        <button
          className="flex gap-2 items-center text-sm text-primary font-semibold min-h-12"
          aria-expanded={choosing}
          onClick={() => choose(!choosing)}
        >
          My mood · {mood[s.side] || "Set mood"}
          <Pencil size={16} />
        </button>
      </div>
      {choosing && (
        <div className="grid grid-cols-2 gap-2">
          {[...moods, ""].map((m) => (
            <button
              key={m}
              className="rounded-xl bg-muted text-sm min-h-12 aria-pressed:bg-outgoing"
              aria-pressed={mood[s.side] === m}
              onClick={() => {
                if (s.act({ kind: "mood", value: m })) choose(false);
              }}
            >
              {m || "Clear mood"}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3">
        {gifts.map((value, i) => {
          const Icon = [Heart, HeartHandshake, Sparkles][i];
          return (
            <button
              key={value}
              aria-pressed={gift === value}
              className="grid justify-items-center gap-1 text-xs min-h-12"
              onClick={() => setGift(value)}
            >
              <span
                className={
                  "size-12 text-[#102F29] rounded-full grid place-items-center " +
                  ["bg-[#f9d7cd]", "bg-[#daf3e5]", "bg-[#f6e7ca]"][i]
                }
              >
                <Icon />
              </span>
              {value}
            </button>
          );
        })}
      </div>
      {gift && (
        <div className="flex gap-1">
          <Button
            className="grow min-w-0"
            onClick={() => {
              if (s.act({ kind: "gift", value: gift })) setGift(undefined);
            }}
          >
            Send {gift}
          </Button>
          <IconButton
            label="Cancel affection"
            icon={X}
            onClick={() => setGift(undefined)}
          />
        </div>
      )}
      <p role="status" className="text-sm text-center">
        {lastGift
          ? (lastGift.side === s.side ? "You" : "Partner") +
            " · " +
            lastGift.value
          : "Shared in this Live chat only"}
      </p>
      <label className="flex items-center justify-between min-h-12 text-sm">
        Vibrate for affection
        <Switch
          checked={buzz}
          disabled={!navigator.vibrate}
          onCheckedChange={(v) => {
            s.vibrate = v;
            toggle(v);
          }}
        />
      </label>
      {!navigator.vibrate && (
        <p className="caption">Vibration isn’t available on this device.</p>
      )}
      <div className="divide-y">
        <Row
          title={pages.notes}
          icon={Mail}
          detail={String(notes.length)}
          onClick={() => navigate("notes")}
        />
        <Row
          title={pages.plans}
          icon={ListChecks}
          detail={plans.filter((x) => !x.done).length + " left"}
          onClick={() => navigate("plans")}
        />
        <Row
          title={pages.drawing}
          icon={Pencil}
          detail={lines.length + " strokes"}
          onClick={() => navigate("drawing")}
        />
        <Row
          title={pages.music}
          icon={Headphones}
          detail={music.track}
          onClick={() => navigate("music")}
        />
        <Row
          title={pages.storage}
          icon={Save}
          onClick={() => navigate("storage")}
        />
      </div>
    </>
  );
}

function Storage({ session: s }: { session: Session }) {
  return (
    <>
      <p>
        Save both moods, notes, plans and drawings on this browser. Saving
        overwrites the previous copy and keeps it after Live chat ends. Anyone
        using this profile can access it.
      </p>
      <Button onClick={() => s.save()}>Save on this device</Button>
      <p>
        Only offer a copy intended for the current partner. Identity is
        unverified. If they accept, the saved content replaces both people’s
        current activities. Music and affection are excluded.
      </p>
      <Button variant="secondary" onClick={() => s.offer()}>
        Offer saved snapshot
      </Button>
    </>
  );
}

function Entries({ session: s, list }: { session: Session; list: Collection }) {
  const note = list === "notes";
  const name = note ? "note" : "plan";
  const items = s.data[list];
  const [draft, write] = useState("");
  const [editing, edit] = useState("");
  const [removing, remove] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const missing = !!editing && !items.some((item) => item.id === editing);
  function reset() {
    edit("");
    write("");
  }
  return (
    <>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const text = draft.trim();
          if (!text || missing) return;
          if (
            s.act(
              editing
                ? { kind: "edit", list, text, target: editing }
                : { kind: "add", list, text },
            )
          )
            reset();
        }}
      >
        <Textarea
          ref={input}
          aria-label={editing ? "Edit " + name : "New " + name}
          maxLength={textLimit}
          placeholder={note ? "Leave a note…" : "Something to try together"}
          className="max-h-36"
          value={draft}
          onChange={(e) => write(e.target.value)}
        />
        {missing && (
          <p role="alert">
            This {name} was deleted. Your draft is still here to copy.
          </p>
        )}
        <div className="flex gap-2">
          {editing && (
            <Button type="button" variant="ghost" onClick={reset}>
              Cancel
            </Button>
          )}
          <Button className="grow" disabled={!draft.trim() || missing}>
            {editing ? "Save " : "Add "}
            {name}
          </Button>
        </div>
      </form>
      {!items.length && <p className="caption">No {list} yet</p>}
      {items
        .slice()
        .reverse()
        .map((item) => (
          <article key={item.id} className="bg-muted p-3 rounded-2xl">
            {note ? (
              <p className="whitespace-pre-wrap wrap-anywhere font-editorial italic text-xl">
                {item.text}
              </p>
            ) : (
              <button
                className="flex gap-2 items-center min-h-12 text-left"
                role="checkbox"
                aria-checked={item.done}
                onClick={() =>
                  s.act({ kind: "done", target: item.id, value: !item.done })
                }
              >
                <span className="size-6 border border-primary rounded-full shrink-0">
                  {item.done && <Check size={22} />}
                </span>
                <span
                  className={
                    "whitespace-pre-wrap wrap-anywhere " +
                    (item.done ? "line-through" : "")
                  }
                >
                  {item.text}
                </span>
              </button>
            )}
            <div className="flex justify-end">
              {removing === item.id ? (
                <>
                  <Button variant="ghost" onClick={() => remove("")}>
                    Keep
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      if (s.act({ kind: "remove", list, target: item.id }))
                        remove("");
                    }}
                  >
                    Delete for both
                  </Button>
                </>
              ) : (
                <>
                  <IconButton
                    label={"Edit " + name}
                    icon={Pencil}
                    onClick={() => {
                      edit(item.id);
                      write(item.text);
                      input.current?.focus();
                    }}
                  />
                  <IconButton
                    label={"Delete " + name}
                    icon={Trash2}
                    onClick={() => remove(item.id)}
                  />
                </>
              )}
            </div>
          </article>
        ))}
    </>
  );
}
