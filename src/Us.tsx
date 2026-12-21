import { useRef, useState, useEffect, type ReactNode } from "react";
import { useDuet, moods, clock, picture } from "./model";
import { Page, IconButton, Drawer, Face } from "./common";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import {
  Sun,
  Heart,
  HeartHandshake,
  Sparkles,
  Pencil,
  Mail,
  Headphones,
  Check,
  ListChecks,
  Send,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  PenLine,
  ChevronRight,
  Coffee,
  Moon,
  Flower2,
  Cloud,
  CloudRain,
  Smile,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { lastTrack } from "./experiences/tracks";
import { Strokes } from "./experiences/Strokes";
import "./experiences/experiences.css";
export { Notes } from "./experiences/Notes";
export { Drawing } from "./experiences/Drawing";

const gestures = [
  {
    title: "Thinking of you",
    phrase: "Thinking of you",
    icon: Heart,
    emoji: "💚",
    color: "bg-[#f9d7cd]",
    motion: "pulse",
    buzz: [30, 70, 30],
  },
  {
    title: "Hug",
    phrase: "A hug for you",
    icon: HeartHandshake,
    emoji: "🫂",
    color: "bg-[#daf3e5]",
    motion: "squeeze",
    buzz: [90],
  },
  {
    title: "Kiss",
    phrase: "A kiss for you",
    icon: Sparkles,
    emoji: "💋",
    color: "bg-[#f6e7ca]",
    motion: "float",
    buzz: [25],
  },
];

function PreviewRow({
  title,
  detail,
  icon: Icon,
  onClick,
  children,
}: {
  title: string;
  detail: string;
  icon: LucideIcon;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      className="us-row flex items-center w-full gap-3.5 px-1.5 text-left hover:bg-card"
      onClick={onClick}
    >
      <Icon className="shrink-0 text-primary" size={22} />
      <span className="min-w-0 grow">
        <span className="block font-semibold">{title}</span>
        <span className="block truncate text-sm text-muted-foreground">
          {detail}
        </span>
      </span>
      {children}
      <ChevronRight className="shrink-0 text-muted-foreground" size={18} />
    </button>
  );
}

function MoodCard() {
  const { db, go } = useDuet();
  const partner = db.partnerMood.trim();
  const Icon =
    [Sun, Coffee, Moon, Flower2, Cloud, Heart, CloudRain, Headphones][
      moods.indexOf(partner)
    ] ?? Smile;
  const label = partner.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, "");
  const feeling = !label
    ? "No mood yet"
    : label === "Missing you"
      ? label
      : "Feeling " + label.toLowerCase();
  return (
    <div className="us-mood rounded-[22px] bg-outgoing">
      <div className="flex items-center gap-2 text-primary font-mono text-[11px] uppercase tracking-wider">
        <span className="truncate">{db.name}’s mood</span>
        <span className="shrink-0">· Simulated</span>
      </div>
      <div className="flex justify-between items-center gap-1 mt-1">
        <h2 className="text-[clamp(24px,7.8vw,30px)] wrap-anywhere">
          {feeling}
        </h2>
        <Icon size={40} aria-hidden className="text-primary shrink-0" />
      </div>
      <button
        className="mt-2 w-full flex text-left items-center gap-2 border-t border-primary/20 min-h-12 font-semibold text-sm text-primary"
        onClick={() => go("mood")}
      >
        <span className="grow wrap-anywhere">
          {db.mood ? "My mood · " + db.mood : "Set my mood"}
        </span>
        <PenLine size={17} />
      </button>
    </div>
  );
}

export function Us() {
  const { db, go } = useDuet();
  const next = db.list.find((item) => !item.done);
  const song = lastTrack(db.msgs);
  return (
    <Page title="Us" bodyClass="experiences">
      <div className="us-home w-full max-w-lg mx-auto">
        <MoodCard />
        <div className="us-gestures grid grid-cols-3">
          {gestures.map(({ title, icon: Icon, color }, index) => (
            <button
              key={title}
              onClick={() => go("affection", index)}
              className="flex flex-col items-center gap-2 rounded-2xl font-medium text-[clamp(12px,3.5vw,14px)]"
            >
              <span
                className={cn(
                  "grid place-items-center rounded-full text-[#102F29]",
                  color,
                )}
              >
                <Icon size={25} />
              </span>
              {title}
            </button>
          ))}
        </div>
        <div className="border-t divide-y">
          <PreviewRow
            icon={Mail}
            title="Love notes"
            detail={db.notes[0]?.text || "Leave the first note"}
            onClick={() => go("notes")}
          />
          <PreviewRow
            icon={Pencil}
            title="Draw together"
            detail={
              db.drawing.length ? "Continue your drawing" : "Start a sketch"
            }
            onClick={() => go("draw")}
          >
            {!!db.drawing.length && (
              <svg
                className="size-10 rounded-lg shrink-0 bg-white"
                viewBox="0 0 360 400"
                aria-label="Drawing preview"
              >
                <Strokes strokes={db.drawing} />
              </svg>
            )}
          </PreviewRow>
          <PreviewRow
            icon={ListChecks}
            title="Bucket list"
            detail={
              next?.text ??
              (db.list.length
                ? "All done! Plan something new"
                : "Add your first plan")
            }
            onClick={() => go("list")}
          />
          <PreviewRow
            icon={Headphones}
            title="Listen together"
            detail={song.title + " · Local audio"}
            onClick={() => go("listen", song.title)}
          >
            <img
              src={song.cover}
              alt=""
              className="size-10 rounded-lg object-cover"
            />
          </PreviewRow>
        </div>
      </div>
    </Page>
  );
}

export function Mood() {
  const { patch, back, db } = useDuet();
  function choose(mood: string) {
    patch(() => ({ mood }));
    back();
  }
  return (
    <Drawer title="My mood">
      <div className="experiences grid grid-cols-2 gap-2 px-1">
        {moods.map((mood) => (
          <button
            key={mood}
            aria-pressed={db.mood === mood}
            className="min-h-12 text-sm font-medium bg-muted rounded-2xl aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            onClick={() => choose(mood)}
          >
            {mood}
          </button>
        ))}
        <Button
          className="col-span-2"
          variant="ghost"
          disabled={!db.mood}
          onClick={() => choose("")}
        >
          Clear mood
        </Button>
      </div>
    </Drawer>
  );
}

export function Affection() {
  const { view, db, home, back, send } = useDuet();
  const [sent, setSent] = useState(false);
  const committed = useRef(false);
  const { phrase, emoji, color, motion, buzz } =
    gestures[view.value] ?? gestures[0];

  function confirm() {
    if (committed.current) return;
    committed.current = true;
    send({ text: phrase + " " + emoji });
    setSent(true);
    if (db.vibrate && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      navigator.vibrate?.(buzz);
  }

  return (
    <Drawer title={phrase}>
      <div className="experiences grid px-2 gap-2 text-center">
        <div
          aria-hidden
          className={cn(
            "us-gift grid place-items-center rounded-full size-24 mx-auto my-3 text-5xl",
            color,
          )}
          data-motion={sent ? motion : undefined}
        >
          {emoji}
        </div>
        <p className="text-sm text-muted-foreground mb-2" role="status">
          {sent
            ? db.offline
              ? "Queued in this chat"
              : "Added to this chat"
            : "Simulated delivery on this device"}
        </p>
        {sent ? (
          <>
            <Button onClick={home}>
              <Check />
              View chat
            </Button>
            <Button variant="ghost" onClick={back}>
              Back to Us
            </Button>
          </>
        ) : (
          <>
            <Button onClick={confirm}>
              <Send />
              <span className="truncate">
                {db.offline ? "Queue for " : "Send to "}
                {db.name}
              </span>
            </Button>
            <Button variant="ghost" onClick={back}>
              Cancel
            </Button>
          </>
        )}
      </div>
    </Drawer>
  );
}
export function MusicRoom() {
  const { db, send, view, home } = useDuet();
  const [track, next] = useState(view.value === "Sunday" ? 1 : 0),
    [on, play] = useState(false),
    [at, seek] = useState(0),
    [total, len] = useState(0);
  const el = useRef<HTMLAudioElement>(null);
  const song = ["Saltwater", "Sunday"][track],
    src = "/" + song.toLowerCase() + ".mp3";
  function change() {
    next(1 - track);
    seek(0);
    play(false);
  }
  return (
    <Page title="Listen together">
      <div className="stack items-center">
        <img
          className="rounded-3xl object-cover w-full max-w-[min(42dvh,335px)] aspect-square"
          alt="Album artwork"
          src={picture(track ? "sun" : "waves")}
        />
        <audio
          ref={el}
          src={src}
          onPlay={() => play(true)}
          onPause={() => play(false)}
          onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => len(e.currentTarget.duration)}
          onEnded={() => seek(0)}
        />
        <div className="w-full max-w-sm">
          <div className="flex justify-between items-center">
            <div>
              <h2>{song}</h2>
              <p className="caption">Sample audio</p>
            </div>
            <IconButton
              label="Share track"
              icon={Send}
              onClick={() => {
                send({ type: "song", text: song, src });
                home();
              }}
            />
          </div>
          <Slider
            className="py-5"
            aria-label="Song position"
            value={[at]}
            step={0.2}
            max={total || 1}
            onValueChange={(v) => {
              el.current!.currentTime = v[0];
              seek(v[0]);
            }}
          />
          <div className="flex justify-between caption">
            <span>{clock(at)}</span>
            <span>{clock(total)}</span>
          </div>
        </div>
        <div className="flex gap-7 items-center">
          <IconButton label="Previous track" icon={SkipBack} onClick={change} />
          <IconButton
            label={on ? "Pause" : "Play"}
            icon={on ? Pause : Play}
            className="send size-16"
            onClick={() => {
              if (on) el.current?.pause();
              else
                el.current?.play().catch(() => toast("Playback unavailable"));
            }}
          />
          <IconButton label="Next track" icon={SkipForward} onClick={change} />
        </div>
        <div className="flex items-center text-sm gap-2">
          <Face className="size-8" />
          {on
            ? "Listening with " + db.name + " · Demo"
            : "Playback is local to this device"}
        </div>
      </div>
    </Page>
  );
}
