// ID 4 only. Control frames are versioned JSON. Binary frames use a fixed
// ASCII UUID, a one-byte attempt and a big-endian byte offset.
export const LIMIT = 16 * 1024 * 1024;
export const CHUNK = 12 * 1024;
export const HEADER = 41;
export const MAX_CONTROL = 2048;
export const kinds = [
  "photo",
  "video",
  "audio",
  "voice",
  "sticker",
  "document",
] as const;
export type Kind = (typeof kinds)[number];
export type Content = { name: string; mime: string; size: number; kind: Kind };
export type Meta = Content & { hash: string };
export type Key = { id: string; attempt: number };
export type Command =
  | "accept"
  | "decline"
  | "cancel"
  | "finish"
  | "verified"
  | "busy"
  | "invalid"
  | "corrupt"
  | "timeout"
  | "limit";
export const validKey = (
  m: Record<string, unknown>,
): m is Record<string, unknown> & Key =>
  typeof m.id === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(m.id) &&
  typeof m.attempt === "number" &&
  Number.isInteger(m.attempt) &&
  m.attempt >= 1 &&
  m.attempt <= 255;

// Remove path components, control characters, hidden direction changes and
// active file extensions. Documents are always downloads with an inert MIME.
export function safeName(input: string) {
  let value = input
    .normalize("NFKC")
    .split(/[\\/]/)
    .pop()!
    .replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, "_")
    .replace(/^[. ]+|[. ]+$/g, "");
  if (!value) value = "attachment";
  value = Array.from(value)
    .slice(0, 100)
    .join("")
    .replace(/[. ]+$/g, "");
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(value)) value = "_" + value;
  if (
    /\.(html?|xhtml|shtml|xml|svgz?|js|mjs|cjs|vbs|exe|com|cmd|bat|ps1|msi|scr|sh|apk|jar|lnk|url|desktop|hta)$/i.test(
      value,
    )
  )
    value += ".download";
  return value;
}
export function readMeta(m: Record<string, unknown>): Meta | undefined {
  const { name, mime, size, hash, kind } = m;
  if (
    typeof name !== "string" ||
    name.length < 1 ||
    name.length > 240 ||
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > LIMIT ||
    typeof mime !== "string" ||
    mime.length > 100 ||
    !/^[a-z0-9][a-z0-9.+_-]*\/[a-z0-9][a-z0-9.+_-]*$/.test(mime) ||
    typeof hash !== "string" ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    !kinds.some((k) => k === kind)
  )
    return;
  if (kind === "photo" && !/^image\/(jpeg|png|gif|webp)$/.test(mime)) return;
  if (kind === "sticker" && !/^image\/(png|gif|webp)$/.test(mime)) return;
  if (kind === "video" && !mime.startsWith("video/")) return;
  if ((kind === "voice" || kind === "audio") && !mime.startsWith("audio/"))
    return;
  return { name: safeName(name), mime, size, hash, kind: kind as Kind };
}

export async function digest(data: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

const ascii = new TextEncoder();
const decoder = new TextDecoder();
export function chunk(key: Key, data: Uint8Array, offset: number) {
  const part = data.subarray(offset, offset + CHUNK);
  const frame = new ArrayBuffer(HEADER + part.length);
  const bytes = new Uint8Array(frame);
  bytes.set(ascii.encode(key.id));
  bytes[36] = key.attempt;
  new DataView(frame).setUint32(37, offset);
  bytes.set(part, HEADER);
  return frame;
}
export function parseChunk(frame: ArrayBuffer) {
  if (frame.byteLength <= HEADER || frame.byteLength > HEADER + CHUNK) return;
  const view = new DataView(frame);
  return {
    id: decoder.decode(new Uint8Array(frame, 0, 36)),
    attempt: view.getUint8(36),
    offset: view.getUint32(37),
    data: new Uint8Array(frame, HEADER),
  };
}
