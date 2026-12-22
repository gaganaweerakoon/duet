import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Check, ImagePlus, Trash2 } from "lucide-react";
import { createStore, del, get, set } from "idb-keyval";
import { Button } from "../../components/ui/button";
import { resizePhoto } from "./photos";

const modes = ["Light", "Dark", "OLED"] as const;
const accents = ["Fern", "Apricot", "Ocean", "Lilac"] as const;
const wallpapers = [
  "Stars & flowers",
  "Moon & hearts",
  "Tides",
  "Plain",
  "Custom",
] as const;
const assets = ["stars-flowers", "moon-hearts", "tides"];
type Prefs = {
  mode: (typeof modes)[number];
  accent: (typeof accents)[number];
  wall: (typeof wallpapers)[number];
};
const defaults: Prefs = {
  mode: "Light",
  accent: "Fern",
  wall: "Stars & flowers",
};
const key = "duet.ui.style.v3";
function readPreferences(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      v &&
      modes.includes(v.mode) &&
      accents.includes(v.accent) &&
      wallpapers.includes(v.wall)
    )
      return { mode: v.mode, accent: v.accent, wall: v.wall };
  } catch {
    /* Storage can be unavailable on a private device. */
  }
  return defaults;
}

let photos: ReturnType<typeof createStore> | undefined;
const store = () => (photos ??= createStore("duet-ui-v3", "local"));

export function clearWallpaper() {
  try {
    if (readPreferences().wall === "Custom")
      localStorage.setItem(
        key,
        JSON.stringify({ ...readPreferences(), wall: defaults.wall }),
      );
  } catch {
    /* The stored photo is checked against pairId before use. */
  }
  void Promise.resolve()
    .then(() => del("photo", store()))
    .catch(() => {});
}

export function useAppearance(pairId: string) {
  const [prefs, change] = useState(readPreferences);
  const [error, fail] = useState("");
  const [photo, setPhoto] = useState<Blob>();
  const [url, setUrl] = useState("");
  const [ready, setReady] = useState(false);
  const ticket = useRef(0);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", prefs.mode !== "Light");
    root.dataset.oled = String(prefs.mode === "OLED");
    root.dataset.accent = prefs.accent;
    document
      .querySelector("meta[name=theme-color]")
      ?.setAttribute(
        "content",
        getComputedStyle(root).getPropertyValue("--card").trim(),
      );
  }, [prefs]);
  useEffect(() => {
    if (!pairId) return;
    const active = ++ticket.current;
    void Promise.resolve()
      .then(() => get("photo", store()))
      .then((stored) => {
        if (active !== ticket.current) return;
        if (
          stored?.pairId === pairId &&
          stored.blob instanceof Blob &&
          stored.blob.type === "image/jpeg"
        )
          setPhoto(stored.blob);
        else {
          if (stored)
            void Promise.resolve()
              .then(() => del("photo", store()))
              .catch(() => {});
          change((current) =>
            current.wall === "Custom"
              ? { ...current, wall: defaults.wall }
              : current,
          );
        }
      })
      .catch(() => {
        if (active === ticket.current)
          fail("Couldn’t open local photo storage.");
      })
      .finally(() => {
        if (active === ticket.current) setReady(true);
      });
    return () => {
      ticket.current++;
      setPhoto(undefined);
      setReady(false);
    };
  }, [pairId]);
  useLayoutEffect(() => {
    if (!photo) {
      setUrl("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function save(patch: Partial<Prefs>) {
    const next = { ...prefs, ...patch };
    change(next);
    fail("");
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      fail("This change only applies until you close Duet.");
    }
  }
  async function choose(file?: File) {
    const active = ++ticket.current;
    setReady(false);
    try {
      const blob = file ? await resizePhoto(file, false) : undefined;
      if (active !== ticket.current || typeof blob === "string") return;
      if (blob) await set("photo", { pairId, blob }, store());
      else await del("photo", store());
      if (active !== ticket.current) return;
      setPhoto(blob);
      save({ wall: blob ? "Custom" : defaults.wall });
    } catch {
      if (active === ticket.current)
        fail(
          file
            ? "Can’t save this photo. Try a JPG, PNG or WebP under 16 MB, or check your storage."
            : "Couldn’t remove the photo. Please retry.",
        );
    } finally {
      if (active === ticket.current) setReady(true);
    }
  }
  return { prefs, save, error, choose, url, ready };
}
type Style = ReturnType<typeof useAppearance>;

export function wallpaper(
  { prefs, url }: Style,
  wall = prefs.wall,
): CSSProperties {
  const pattern = assets[wallpapers.indexOf(wall)];
  if (wall === "Custom" && url)
    return {
      backgroundImage: 'url("' + url + '")',
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  return {
    backgroundImage: pattern
      ? "linear-gradient(var(--d-wash),var(--d-wash)), url(/patterns/" +
        pattern +
        ".svg)"
      : "none",
    backgroundSize: "180px auto",
  };
}
export function Appearance({ style }: { style: Style }) {
  const { prefs, save, error, ready, choose, url } = style;
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="d-options">
      <fieldset>
        <legend>Theme</legend>
        <div className="d-segments">
          {modes.map((mode) => (
            <button
              key={mode}
              aria-pressed={prefs.mode === mode}
              onClick={() => save({ mode })}
            >
              {mode}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Accent</legend>
        <div className="d-swatches">
          {accents.map((accent, i) => (
            <button
              key={accent}
              aria-pressed={prefs.accent === accent}
              onClick={() => save({ accent })}
            >
              <span
                style={{
                  background: ["#006849", "#a94822", "#105b8c", "#654497"][i],
                }}
              >
                {prefs.accent === accent && <Check size={20} />}
              </span>
              {accent}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Chat background</legend>
        <p className="d-caption">
          Only on this device. Ending the pairing removes your custom photo.
        </p>
        <div className="d-walls">
          {wallpapers.map((wall) =>
            wall !== "Custom" || url ? (
              <button
                key={wall}
                onClick={() => save({ wall })}
                aria-pressed={prefs.wall === wall}
                disabled={!ready && wall === "Custom"}
              >
                <span
                  style={{
                    ...wallpaper(style, wall),
                    backgroundSize: wall === "Custom" ? "cover" : "114px auto",
                  }}
                >
                  {prefs.wall === wall && <Check size={22} />}
                </span>
                {wall}
              </button>
            ) : null,
          )}
        </div>
        <input
          ref={picker}
          hidden
          type="file"
          aria-label="Background photo"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void choose(file);
            e.target.value = "";
          }}
        />
        <Button
          variant="outline"
          onClick={() => picker.current?.click()}
          disabled={!ready}
        >
          <ImagePlus />
          {url ? "Replace photo" : "Use a photo"}
        </Button>
        {url && (
          <Button variant="ghost" onClick={() => choose()} disabled={!ready}>
            <Trash2 />
            Remove photo
          </Button>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
