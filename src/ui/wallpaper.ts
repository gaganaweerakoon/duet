import { picture } from "../model";

export const patterns = {
  "Stars & flowers": "stars-flowers",
  "Moon & hearts": "moon-hearts",
  Tides: "tides",
};
export const walls = [
  ...Object.keys(patterns),
  "Plain",
  "sea",
  "forest",
  "flower",
  "sun",
  "coast",
];
export function wallpaperStyle(wall: string, sample = false) {
  if (wall === "Plain") return {};
  if (Object.hasOwn(patterns, wall)) {
    const name = patterns[wall as keyof typeof patterns];
    return {
      backgroundImage: "url(/patterns/" + name + ".svg)",
      backgroundSize: sample ? "104px auto" : "180px auto",
      backgroundRepeat: "repeat",
    };
  }
  return {
    backgroundImage: "url(" + picture(wall) + ")",
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
}
