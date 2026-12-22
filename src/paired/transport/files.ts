import { seal, open } from "./crypto";
import { type Requester, Refusal } from "./api";
import { MAX_FILE_BYTES } from "./types";
const chunkSize = 256 * 1024;
const check = (n: number) => {
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_FILE_BYTES)
    throw Error("Choose a nonempty file up to 16 MiB.");
};
async function retry<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Refusal && e.status === 503) return fn();
    throw e;
  }
}
export async function upload(
  api: Requester,
  key: CryptoKey,
  blob: Blob,
  signal?: AbortSignal,
) {
  check(blob.size);
  const mime = blob.type.split(";")[0].trim() || "application/octet-stream";
  const file = crypto.randomUUID(),
    bytes = blob.size;
  try {
    await retry(() => api("begin", { file, bytes, mime }, signal));
    for (let i = 0, part = 0; i < bytes; i += chunkSize, part++) {
      signal?.throwIfAborted();
      const box = await seal(
        key,
        JSON.stringify([file, part, bytes, mime]),
        new Uint8Array(await blob.slice(i, i + chunkSize).arrayBuffer()),
      );
      await retry(() => api("put", { file, part, box }, signal));
    }
    await retry(() => api("finish", { file }, signal));
    return file;
  } catch (e) {
    void api("remove", { file }).catch(() => {});
    throw e;
  }
}
export async function download(
  api: Requester,
  key: CryptoKey,
  file: string,
  signal?: AbortSignal,
) {
  const { bytes, mime } = await retry(() => api("meta", { file }, signal));
  check(bytes);
  const pieces: ArrayBuffer[] = [];
  for (let i = 0, part = 0; i < bytes; i += chunkSize, part++) {
    const { box } = await retry(() => api("get", { file, part }, signal));
    const data = await open(
      key,
      JSON.stringify([file, part, bytes, mime]),
      box,
    );
    signal?.throwIfAborted();
    if (data.byteLength !== Math.min(bytes - i, chunkSize))
      throw Error("Incomplete attachment.");
    pieces.push(data);
  }
  return new Blob(pieces, { type: mime });
}
