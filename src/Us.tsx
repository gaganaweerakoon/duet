import { type ReactNode } from "react";
import { useDuet, moods } from "./model";
import { Page, Drawer } from "./common";
import { Button } from "@/components/ui/button";
import {
  Sun,
  Heart,
  Pencil,
  Mail,
  Headphones,
  ListChecks,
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

import { lastTrack } from "./experiences/tracks";
import { Strokes } from "./experiences/Strokes";
import "./experiences/experiences.css";
export { Notes } from "./experiences/Notes";
export { Drawing } from "./experiences/Drawing";
export { MusicRoom } from "./experiences/MusicRoom";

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
    <button className="us-row" onClick={onClick}>
      <span className="tool-icon">
        <Icon size={21} />
      </span>
      <span className="min-w-0 grow">
        <span className="block font-semibold">{title}</span>
        <span className="tool-summary">{detail}</span>
      </span>
      {children}
      <ChevronRight className="shrink-0 text-muted-foreground" size={18} />
    </button>
  );
}

function MoodCard() {
  const { db, go } = useDuet();
  const partner = db.partnerMood?.trim() ?? "";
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
    <div
      className="us-mood rounded-[22px] bg-outgoing"
      style={{
        backgroundImage:
          "linear-gradient(110deg,var(--outgoing) 42%,transparent),url(/patterns/stars-flowers.svg)",
        backgroundSize: "auto,155px",
      }}
    >
      <div className="flex items-center gap-2 text-primary font-mono text-[11px] uppercase tracking-wider">
        <span className="truncate">{db.name}’s mood</span>
        <span className="shrink-0">· Simulated</span>
      </div>
      <div className="flex justify-between items-center gap-1 mt-1">
        <h2 className="text-[23px] wrap-anywhere">{feeling}</h2>
        <Icon size={32} aria-hidden className="text-primary shrink-0" />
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
        <h3 className="mt-5 mb-2 px-1">Together</h3>
        <div className="shared-tools">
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
