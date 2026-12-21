import { Check, CheckCheck, Image, Moon, MoonStar, Sun } from "lucide-react";
import { Page, Row } from "../common";
import { picture, useDuet } from "../model";

const themes = [
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
  ["oled", "OLED black", MoonStar],
] as const;
const colors = [
  ["Mint", "#AAEBC9"],
  ["Apricot", "#FFAC83"],
  ["Ocean", "#ADDDF9"],
  ["Lilac", "#DBCDFF"],
];
const walls = ["Plain", "sea", "forest", "flower", "sun", "coast"];

function Preview() {
  const { db } = useDuet();
  return (
    <div
      className="chat-preview"
      role="group"
      aria-label="Live chat preview"
      style={
        db.wall === "Plain"
          ? undefined
          : { backgroundImage: "url(" + picture(db.wall) + ")" }
      }
    >
      <div className="preview-bubble theirs">
        Remember this beach?
        <span className="meta">9:36</span>
      </div>
      <div className="preview-bubble own self-end">
        Let’s go back this weekend.
        <span className="meta">
          9:40 <CheckCheck size={16} className="text-primary" />
        </span>
      </div>
    </div>
  );
}

export function Appearance() {
  const { view, db, patch, go } = useDuet();
  const wallpaper = view.name === "wallpaper";
  return (
    <Page title={wallpaper ? "Wallpaper" : "Appearance"}>
      <div className="stack appearance">
        <Preview />
        {wallpaper ? (
          <>
            <h3>Chat background</h3>
            <div className="grid grid-cols-3 gap-3">
              {walls.map((wall) => (
                <button
                  key={wall}
                  aria-pressed={db.wall === wall}
                  className="wall-option"
                  onClick={() => patch(() => ({ wall }))}
                >
                  <span
                    className="block aspect-square bg-background bg-center bg-cover"
                    style={
                      wall === "Plain"
                        ? undefined
                        : { backgroundImage: "url(" + picture(wall) + ")" }
                    }
                  />
                  <span className="block py-2 capitalize text-sm font-medium">
                    {wall}
                  </span>
                  {db.wall === wall && (
                    <Check
                      size={24}
                      className="absolute top-1 right-1 p-1 rounded-full text-primary-foreground bg-primary"
                    />
                  )}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <h3>Theme</h3>
            <div className="grid grid-cols-3 gap-2">
              {themes.map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  aria-pressed={mode === db.mode}
                  className="theme-option"
                  onClick={() => patch(() => ({ mode }))}
                >
                  <Icon size={22} />
                  {label}
                </button>
              ))}
            </div>
            <h3>Chat color</h3>
            <div className="surface grid grid-cols-4 gap-1 py-3">
              {colors.map(([accent, swatch]) => (
                <button
                  key={accent}
                  aria-pressed={db.accent === accent}
                  className="grid justify-items-center gap-2 py-2 text-sm font-medium rounded-xl"
                  onClick={() => patch(() => ({ accent }))}
                >
                  <span
                    style={{ backgroundColor: swatch }}
                    className="size-11 grid place-items-center rounded-full text-[#102F29]"
                  >
                    {accent === db.accent && <Check />}
                  </span>
                  {accent}
                </button>
              ))}
            </div>
            <div className="surface">
              <Row
                icon={Image}
                title="Choose wallpaper"
                detail={db.wall}
                onClick={() => go("wallpaper")}
              />
            </div>
          </>
        )}
        <p className="caption text-center">
          Changes apply immediately on this device.
        </p>
      </div>
    </Page>
  );
}
