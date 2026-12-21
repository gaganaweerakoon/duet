import { useRef, useState, useEffect } from "react";
import {
  useDuet,
  moods,
  day,
  id,
  saveBlob,
  clock,
  picture,
  type Stroke,
} from "./model";
import { Page, Row, IconButton, Drawer, Face } from "./common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  Trash2,
  Undo2,
  ListChecks,
  Send,
  Plus,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  PenLine,
} from "lucide-react";
import { cn } from "@/lib/utils";
export function Us() {
  const { db, go } = useDuet();
  return (
    <Page title="Us">
      <div className="stack">
        <div className="bg-outgoing rounded-[24px] px-5 pt-5 pb-3">
          <p className="text-sm font-medium text-primary">{db.name}’s mood</p>
          <div className="flex items-center justify-between my-3">
            <h2 className="text-[29px]">Feeling sunny</h2>
            <Sun size={40} className="text-primary" />
          </div>
          <button
            className="text-primary flex gap-2 items-center font-semibold text-sm min-h-12"
            onClick={() => go("mood")}
          >
            {db.mood ? "My mood · " + db.mood : "Set my mood"}
            <PenLine size={16} />
          </button>
        </div>
        <div className="grid grid-cols-3 py-3">
          {[Heart, HeartHandshake, Sparkles].map((Icon, i) => (
            <button
              key={i}
              className="grid gap-2 justify-items-center font-medium text-[13px]"
              onClick={() => go("affection", i)}
            >
              <span
                className={cn(
                  "text-[#102F29] rounded-full grid place-items-center size-16",
                  ["bg-[#F9D7CD]", "bg-[#DAF3E5]", "bg-[#F6E7CA]"][i],
                )}
              >
                <Icon size={26} />
              </span>
              {["Thinking of you", "Hug", "Kiss"][i]}
            </button>
          ))}
        </div>
        <div className="divide-y">
          <Row
            icon={Mail}
            title="Love notes"
            sub="A little something for later"
            onClick={() => go("notes")}
          />
          <Row
            icon={Pencil}
            title="Draw together"
            sub="Open our canvas"
            onClick={() => go("draw")}
          />
          <Row
            icon={ListChecks}
            title="Bucket list"
            sub={db.list.filter((x) => !x.done).length + " left to try"}
            onClick={() => go("list")}
          />
          <Row
            icon={Headphones}
            title="Listen together"
            sub="Choose a song"
            onClick={() => go("listen")}
          />
        </div>
      </div>
    </Page>
  );
}
export function Mood() {
  const { patch, back, db } = useDuet();
  return (
    <Drawer title="My mood">
      <div className="grid grid-cols-2 gap-2">
        {[...moods, ""].map((m) => (
          <Button
            className="px-2"
            variant={db.mood === m ? "default" : "secondary"}
            key={m}
            onClick={() => {
              patch({ mood: m });
              back();
            }}
          >
            {m || "Clear mood"}
          </Button>
        ))}
      </div>
    </Drawer>
  );
}
export function Affection() {
  const { view, db, home, back, send } = useDuet();
  const [sent, animate] = useState(false);
  const i = view.value;
  const icon = ["💚", "🫂", "💋"][i];
  const phrase = ["Thinking of you", "A hug for you", "A kiss for you"][i];
  useEffect(() => {
    if (sent) {
      const t = setTimeout(home, 1600);
      return () => clearTimeout(t);
    }
  }, [sent]);
  if (sent)
    return (
      <button
        onClick={home}
        className="page bg-outgoing justify-center items-center"
      >
        <span className="affection text-[100px]">{icon}</span>
        <h2 className="mt-10">Sent to {db.name}</h2>
      </button>
    );
  return (
    <Drawer title={phrase}>
      <div className="px-2 grid gap-2">
        <p className="text-6xl py-5 text-center">{icon}</p>
        <Button
          onClick={() => {
            animate(true);
            if (db.vibrate) navigator.vibrate?.([35, 65, 35]);
            send({ text: phrase + " " + icon });
          }}
        >
          Send to {db.name}
        </Button>
        <Button variant="ghost" onClick={back}>
          Cancel
        </Button>
      </div>
    </Drawer>
  );
}
export function Notes() {
  const { db, patch, view } = useDuet(),
    list = view.name === "list";
  const [text, set] = useState("");
  function submit() {
    if (!text.trim()) return;
    const item = { text: text.trim(), id: id() };
    patch(
      list
        ? { list: [{ ...item, done: false }, ...db.list] }
        : { notes: [{ ...item, own: true, at: Date.now() }, ...db.notes] },
    );
    set("");
  }
  return (
    <Page title={list ? "Bucket list" : "Love notes"}>
      <div className="stack">
        {list ? (
          <div className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => set(e.target.value)}
              placeholder="Something to try together"
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
              }}
            />
            <IconButton
              label="Add to list"
              className="send"
              icon={Plus}
              onClick={submit}
            />
          </div>
        ) : (
          <div className="surface p-3">
            <Textarea
              value={text}
              className="bg-transparent border-0 shadow-none"
              onChange={(e) => set(e.target.value)}
              placeholder={"Leave " + db.name + " a note…"}
            />
            <Button
              onClick={submit}
              disabled={!text.trim()}
              className="w-full mt-2"
            >
              Leave note
            </Button>
          </div>
        )}
        {list ? (
          <div className="surface divide-y">
            {db.list.map((m) => (
              <div className="flex items-center gap-2 py-2 px-3" key={m.id}>
                <button
                  className="grow flex items-center text-left gap-3 min-h-12"
                  role="checkbox"
                  aria-checked={m.done}
                  onClick={() =>
                    patch({
                      list: db.list.map((a) =>
                        a.id === m.id ? { ...a, done: !a.done } : a,
                      ),
                    })
                  }
                >
                  <span
                    className={cn(
                      "size-6 rounded-full border border-primary grid place-items-center shrink-0",
                      m.done && "bg-primary text-primary-foreground",
                    )}
                  >
                    {m.done && <Check size={16} />}
                  </span>
                  <span
                    className={cn(
                      "wrap-anywhere",
                      m.done && "line-through text-muted-foreground",
                    )}
                  >
                    {m.text}
                  </span>
                </button>
                <IconButton
                  icon={Trash2}
                  label="Remove item"
                  onClick={() =>
                    patch({ list: db.list.filter((a) => a.id !== m.id) })
                  }
                />
              </div>
            ))}
          </div>
        ) : (
          db.notes.map((m) => (
            <article
              key={m.id}
              className={cn(
                "rounded-3xl p-5",
                m.own ? "bg-outgoing" : "bg-card",
              )}
            >
              <p className="font-editorial italic text-[27px] leading-tight my-4 whitespace-pre-wrap wrap-anywhere">
                {m.text}
              </p>
              <div className="flex justify-between items-center caption">
                {m.own ? "You" : db.name} · {day(m.at)}
                {m.own && (
                  <IconButton
                    icon={Trash2}
                    label="Delete note"
                    onClick={() =>
                      patch({
                        notes: db.notes.filter((item) => item.id !== m.id),
                      })
                    }
                  />
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </Page>
  );
}
export function Drawing() {
  const { db, patch, send, home } = useDuet();
  const [color, pick] = useState("#006849"),
    [stroke, sketch] = useState<Stroke | null>(null),
    [width, weight] = useState(5);
  const svg = useRef<SVGSVGElement>(null);
  function coords(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return (
      Math.round(((e.clientX - r.left) / r.width) * 360) +
      " " +
      Math.round(((e.clientY - r.top) / r.height) * 400)
    );
  }
  function finish() {
    if (!stroke) return;
    patch({ drawing: [...db.drawing, stroke] });
    sketch(null);
  }
  async function share() {
    const str = new XMLSerializer().serializeToString(svg.current!);
    const u = URL.createObjectURL(new Blob([str], { type: "image/svg+xml" }));
    try {
      const img = new window.Image();
      img.src = u;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 720;
      canvas.height = 800;
      canvas.getContext("2d")!.drawImage(img, 0, 0, 720, 800);
      const b = await new Promise<Blob>((r) => canvas.toBlob((f) => r(f!)));
      send({ type: "art", src: await saveBlob(b) });
      home();
    } catch {
      toast("Couldn’t save the drawing.");
    } finally {
      URL.revokeObjectURL(u);
    }
  }
  return (
    <Page
      title="Draw together"
      right={
        <IconButton
          icon={Undo2}
          label="Undo"
          onClick={() => patch({ drawing: db.drawing.slice(0, -1) })}
        />
      }
    >
      <div className="stack items-center">
        <svg
          className="w-full max-w-[min(440px,52dvh)] h-auto touch-none rounded-2xl"
          ref={svg}
          width="360"
          height="400"
          viewBox="0 0 360 400"
          aria-label="Drawing canvas"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            sketch({ d: "M" + coords(e) + " l0.01 0", color, width });
          }}
          onPointerMove={(e) => {
            if (stroke && e.buttons)
              sketch({ ...stroke, d: stroke.d + " L" + coords(e) });
          }}
          onPointerUp={finish}
          onPointerCancel={finish}
        >
          <rect width="360" height="400" fill="#fff" />
          {[...db.drawing, stroke].map(
            (s, i) =>
              s && (
                <path
                  key={i}
                  d={s.d}
                  stroke={s.color}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={s.width}
                  fill="none"
                />
              ),
          )}
        </svg>
        <div className="flex flex-wrap justify-center">
          {[
            "#006849",
            "#102F29",
            "#E06934",
            "#C73872",
            "#297DCC",
            "#8866DD",
          ].map((c) => (
            <button
              className="size-12 grid place-items-center"
              key={c}
              aria-label={"Ink " + c}
              onClick={() => pick(c)}
            >
              <span
                className="rounded-full size-8 grid place-items-center text-white"
                style={{ background: c }}
              >
                {c === color && <Check />}
              </span>
            </button>
          ))}
        </div>
        <div className="flex gap-4 w-full items-center">
          <span className="text-sm shrink-0">Brush · {width}</span>
          <Slider
            aria-label="Brush width"
            min={2}
            max={20}
            step={1}
            value={[width]}
            onValueChange={(v) => weight(v[0])}
          />
          <IconButton
            icon={Trash2}
            label="Clear canvas"
            onClick={() => {
              if (confirm("Clear your drawing?")) patch({ drawing: [] });
            }}
          />
        </div>
        <Button
          className="w-full"
          disabled={!db.drawing.length}
          onClick={share}
        >
          <Send />
          Send drawing
        </Button>
      </div>
    </Page>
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
