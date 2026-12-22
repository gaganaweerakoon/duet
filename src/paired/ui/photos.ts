// Only user-chosen raster files enter the canvas. Re-encoding also discards
// the original metadata. Never render a partner-supplied http(s) URL.
export async function resizePhoto(file: File, avatar: boolean) {
  if (
    !/^image\/(jpeg|png|webp)$/.test(file.type) ||
    file.size > 16 * 1024 * 1024 ||
    !file.size
  )
    throw new Error("Choose a JPG, PNG or WebP photo up to 16 MB.");
  const source = await createImageBitmap(file);
  try {
    const { width, height } = source;
    if (!width || !height || width * height > 50_000_000)
      throw Error("Photo too large.");
    const sw = avatar ? Math.min(width, height) : width;
    const sh = avatar ? sw : height;
    const scale = Math.min(1, (avatar ? 160 : 1440) / Math.max(sw, sh));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("No image decoder.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      source,
      (width - sw) / 2,
      (height - sh) / 2,
      sw,
      sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    if (avatar) {
      const photo = canvas.toDataURL("image/jpeg", 0.76);
      if (!validPhoto(photo)) throw Error("Try a simpler photo.");
      return photo;
    }
    return await new Promise<Blob>((ok, fail) =>
      canvas.toBlob(
        (b) => (b ? ok(b) : fail(new Error("Photo unavailable."))),
        "image/jpeg",
        0.84,
      ),
    );
  } finally {
    source.close();
  }
}

export function validPhoto(photo: unknown): photo is string {
  return (
    typeof photo === "string" &&
    photo.length <= 40000 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo)
  );
}
