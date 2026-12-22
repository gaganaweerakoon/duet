import { imageFormat } from "../../../media-calls/photo";

// Bound the declared canvas before handing a local or remote image to a
// decoder. Unknown dimensions and unusually long JPEG headers are download-only.
export async function previewable(file: Blob, mime: string) {
  const format = await imageFormat(file);
  if (!format || mime !== "image/" + format) return false;
  const data = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
  const fits = (width: number, height: number) =>
    width > 0 && height > 0 && width * height <= 48_000_000;
  if (format === "gif")
    return (
      data.byteLength >= 10 &&
      fits(data.getUint16(6, true), data.getUint16(8, true))
    );
  if (format === "png")
    return (
      data.byteLength >= 24 &&
      data.getUint32(12) === 0x49484452 &&
      fits(data.getUint32(16), data.getUint32(20))
    );
  if (format === "webp") {
    if (data.byteLength < 30) return false;
    const kind = String.fromCharCode(...new Uint8Array(data.buffer, 12, 4));
    if (kind === "VP8X")
      return fits(
        1 + (data.getUint32(23, true) >>> 8),
        1 + (data.getUint32(26, true) >>> 8),
      );
    if (kind === "VP8 ")
      return fits(
        data.getUint16(26, true) & 0x3fff,
        data.getUint16(28, true) & 0x3fff,
      );
    if (kind === "VP8L") {
      const bits = data.getUint32(21, true);
      return fits(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff));
    }
    return false;
  }
  // JPEG start-of-frame segments precede scan data. Skip metadata by length.
  let i = 2;
  while (i + 9 <= data.byteLength && data.getUint8(i++) === 0xff) {
    const marker = data.getUint8(i++);
    if (marker === 0xff) {
      i--;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return false;
    const length = data.getUint16(i);
    if (length < 2) return false;
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return length >= 7 && fits(data.getUint16(i + 5), data.getUint16(i + 3));
    i += length;
  }
  return false;
}
