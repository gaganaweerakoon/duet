import {
  readMeta,
  LIMIT,
  digest,
  safeName,
  type Kind,
  type Meta,
} from "../../live/features/media/wire";
import { previewable } from "../../live/features/media/raster";
import { type Pair } from "./model";

export const STICKER_LIMIT = 2 * 1024 * 1024;
export const AUTO_LIMIT = 1024 * 1024;
export const fileLimit = LIMIT;
export type FileData = Meta & {
  ref: string;
  circle?: boolean;
  lossy?: boolean;
};
export const inlineMime =
  /^(?:image\/(?:png|jpeg|gif|webp)|audio\/(?:mpeg|webm|ogg|mp4|wav|aac|x-wav|flac|3gpp)|video\/(?:webm|mp4|quicktime|3gpp|ogg))$/;
export function fileData(kind: string, value: unknown): FileData | undefined {
  if (
    (kind !== "file" && kind !== "sticker") ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  )
    return;
  const data = value as Record<string, unknown>;
  const m = readMeta(data);
  const ref = data.ref;
  if (
    !m ||
    typeof ref !== "string" ||
    ref.length > 2048 ||
    !ref ||
    /[\s\p{Cc}]/u.test(ref)
  )
    return;
  if (
    (kind === "sticker") !== (m.kind === "sticker") ||
    (kind === "sticker" && m.size > STICKER_LIMIT)
  )
    return;
  if (m.kind !== "document" && !inlineMime.test(m.mime)) return;
  return {
    ...m,
    ref,
    circle: m.kind === "video" && data.circle === true,
    lossy: m.kind === "photo" && data.lossy === true,
  };
}
export type Draft = {
  file: Blob;
  name: string;
  kind: Kind;
  circle?: boolean;
  lossy?: boolean;
};
export async function share(
  pair: Pair,
  draft: Draft,
  signal: AbortSignal,
  reply?: string,
  committing?: () => void,
) {
  const { file, kind } = draft;
  if (!file.size || file.size > LIMIT || !pair.connected || pair.unpairPending)
    throw Error("File or connection unavailable");
  const type = file.type.split(";")[0].toLowerCase();
  const mime = kind === "document" ? "application/octet-stream" : type;
  const name = safeName(draft.name);
  const hash = await digest(await file.arrayBuffer());
  signal.throwIfAborted();
  const event = kind === "sticker" ? "sticker" : "file";
  const meta = {
    name,
    mime,
    size: file.size,
    kind,
    hash,
    circle: !!draft.circle,
    lossy: !!draft.lossy,
  };
  if (!fileData(event, { ...meta, ref: "pending" }))
    throw Error("Unsupported format");
  const ref = await pair.upload(
    file.type === mime ? file : file.slice(0, file.size, mime),
    signal,
  );
  try {
    signal.throwIfAborted();
    // Once metadata is durably queued only the normal delete action can undo it.
    committing?.();
    return await pair.send(event, {
      ...meta,
      ref,
      ...(reply ? { reply } : {}),
    });
  } catch (error) {
    await pair.removeFile(ref).catch(() => {});
    throw error;
  }
}
export async function retrieve(
  pair: Pair,
  data: FileData,
  signal: AbortSignal,
) {
  const blob = await pair.download(data.ref, signal);
  signal.throwIfAborted();
  if (
    blob.size !== data.size ||
    (await digest(await blob.arrayBuffer())) !== data.hash
  )
    throw Error();
  signal.throwIfAborted();
  const file = blob.slice(
    0,
    blob.size,
    data.kind === "document" ? "application/octet-stream" : data.mime,
  );
  if (
    (data.kind === "photo" || data.kind === "sticker") &&
    !(await previewable(file, data.mime))
  )
    throw Error();
  return file;
}
