import { MAX_EVENT_BYTES } from "./types";
const utf8 = new TextEncoder();
const random = (length: number) =>
  crypto.getRandomValues(new Uint8Array(length));
function base64(bytes: Uint8Array) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(out);
}
const url64 = (data: Uint8Array) =>
  base64(data).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const token = () => url64(random(32));
export function identity(value: string) {
  const text = value.trim();
  if (!text || text.length > 80 || /[\u0000-\u001f\u007f]/.test(text))
    throw Error("Enter a name of up to 80 characters.");
  return text;
}
export async function credentials(code?: string) {
  const invite =
    code === undefined
      ? "D3." + crypto.randomUUID() + "." + token()
      : code.trim();
  const match =
    /^D3\.([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.([\w-]{43})$/.exec(
      invite,
    );
  if (!match) throw Error("Check the invitation and paste the complete code.");
  const [, pairId, secret] = match;
  const root = await crypto.subtle.importKey(
    "raw",
    decode(secret.replaceAll("-", "+").replaceAll("_", "/")),
    "HKDF",
    false,
    ["deriveKey", "deriveBits"],
  );
  const params = (info: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: utf8.encode(pairId),
    info: utf8.encode("duet/3/" + info),
  });
  const derive = async (label: string) =>
    new Uint8Array(await crypto.subtle.deriveBits(params(label), root, 256));
  const key = await crypto.subtle.deriveKey(
    params("content"),
    root,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const verification = Array.from((await derive("compare")).slice(0, 6), (x) =>
    x.toString(16).padStart(2, "0"),
  )
    .join("")
    .match(/.{4}/g)!
    .join(" ");
  return {
    pairId,
    invite,
    key,
    ticket: url64(await derive("claim")),
    verification,
    pass: token(),
  };
}
export function encode(value: unknown) {
  const bytes = utf8.encode(JSON.stringify(value));
  if (bytes.length > MAX_EVENT_BYTES)
    throw Error("This update exceeds the 64 KiB limit.");
  return bytes;
}
export async function seal(
  key: CryptoKey,
  context: string,
  bytes: Uint8Array<ArrayBuffer>,
) {
  const iv = random(12);
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8.encode(context) },
    key,
    bytes,
  );
  const packed = new Uint8Array(12 + sealed.byteLength);
  packed.set(iv);
  packed.set(new Uint8Array(sealed), 12);
  return base64(packed);
}
export async function open(key: CryptoKey, context: string, box: string) {
  const bytes = decode(box);
  return crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: bytes.subarray(0, 12),
      additionalData: utf8.encode(context),
    },
    key,
    bytes.subarray(12),
  );
}
export async function unpack(key: CryptoKey, context: string, box: string) {
  return JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(
      await open(key, context, box),
    ),
  );
}
export function lifetime(kind: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9.:_-]{0,63}$/.test(kind))
    throw Error("Invalid event type.");
  switch (kind.toLowerCase().split(/[.:_-]/)[0]) {
    case "typing":
      return 7;
    case "gesture":
      return 15;
    case "signal":
    case "call":
      return 45;
    case "music":
      return 60;
    default:
      return 0;
  }
}
