// Encode only known opaque stills. Canvas drops extra frames, metadata and alpha.
export type Photo = { blob: Blob; width: number; height: number };
export type Sizes = { original: Photo; high: Photo; note: string };

export async function imageFormat(file: Blob) {
  const data = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const head = String.fromCharCode(...data);
  if (head.startsWith("\xff\xd8\xff")) return "jpeg";
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (/^GIF8[79]a/.test(head)) return "gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "webp";
}

async function protectedFormat(file: Blob) {
  const format = await imageFormat(file);
  if (format === "jpeg") return false;
  // VP8X has animation and transparency flags. Keep lossless WebP unchanged.
  if (format === "webp") {
    const header = new Uint8Array(await file.slice(12, 21).arrayBuffer());
    const kind = String.fromCharCode(...header.slice(0, 4));
    return kind !== "VP8 " && !(kind === "VP8X" && !(header[8] & 0x12));
  }
  if (format !== "png") return true;
  // APNG acTL and PNG tRNS must precede IDAT. Bound metadata inspection.
  const data = new DataView(await file.slice(0, 262144).arrayBuffer());
  if (data.byteLength < 33 || ![0, 2, 3].includes(data.getUint8(25)))
    return true;
  for (let i = 8; i + 8 <= data.byteLength; i += 12 + data.getUint32(i)) {
    const chunk = String.fromCharCode(...new Uint8Array(data.buffer, i + 4, 4));
    if (chunk === "acTL" || chunk === "tRNS") return true;
    if (chunk === "IDAT") return false;
  }
  return true;
}

export async function sizePhoto(
  image: HTMLImageElement,
  blob: Blob,
  signal: AbortSignal,
): Promise<Sizes> {
  // The browser applies EXIF orientation to both natural dimensions and drawImage.
  const width = image.naturalWidth,
    height = image.naturalHeight;
  const original = { blob, width, height };
  const keep = (note: string) => ({ original, high: original, note });
  if (blob.size <= 1_000_000) return keep("Already small · original kept");
  const canvas = document.createElement("canvas");
  try {
    if (await protectedFormat(blob))
      return keep("Original kept to preserve format, transparency or motion");
    const ctx = canvas.getContext("2d");
    if (!ctx) return keep("Resizing unavailable · original kept");
    // Every attempt samples the original, never an earlier JPEG.
    let scale = Math.min(1, 2560 / Math.max(width, height));
    let best: Photo | undefined;
    for (const quality of [0.92, 0.85, 0.78, 0.82, 0.78, 0.76]) {
      signal.throwIfAborted();
      const w = Math.max(1, Math.round(width * scale)),
        h = Math.max(1, Math.round(height * scale));
      if (canvas.width !== w || canvas.height !== h || !best) {
        canvas.width = w;
        canvas.height = h;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, 0, 0, w, h);
      }
      const encoded = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (!encoded || encoded.type !== "image/jpeg") break;
      if (!best || encoded.size < best.blob.size)
        best = { blob: encoded, width: w, height: h };
      if (encoded.size <= 1_000_000) break;
      if (quality <= 0.78 || quality === 0.82)
        scale *= Math.min(0.9, Math.sqrt(850_000 / encoded.size));
    }
    if (!best || best.blob.size >= blob.size)
      return keep("No smaller copy available · original kept");
    return { original, high: best, note: "Lossy JPEG · metadata removed" };
  } catch {
    signal.throwIfAborted();
    return keep("Resizing unavailable · original kept");
  } finally {
    canvas.width = canvas.height = 0;
  }
}
