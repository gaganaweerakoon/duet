import { useEffect, useRef, useState } from "react";
import { createStore, del, get, set, update } from "idb-keyval";
import { imageFormat } from "../../media-calls/photo";
import { digest, safeName } from "../../live/features/media/wire";
import { previewable } from "../../live/features/media/raster";
import { STICKER_LIMIT } from "./files";

export type Sticker = {
  id: string;
  file: Blob;
  name: string;
  favorite: boolean;
  recent: number;
  linked?: boolean;
};
type Directory = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<
    [string, FileSystemFileHandle | FileSystemDirectoryHandle]
  >;
  queryPermission: (opt: { mode: "read" }) => Promise<PermissionState>;
  requestPermission: (opt: { mode: "read" }) => Promise<PermissionState>;
};
type Folder = { id: string; handle: Directory; seen: string[] };
type Picker = () => Promise<Directory>;
let db: ReturnType<typeof createStore> | undefined;
const store = () => (db ??= createStore("duet-stickers-v3", "local"));
const list = () => get<Sticker[]>("stickers", store()).then((l) => l ?? []);
const folder = () => get<Folder>("folder", store());
const result = (n: number, dup: number, invalid: number, full: number) =>
  n +
  " added · " +
  dup +
  " already saved · " +
  invalid +
  " unreadable or too large" +
  (full ? " · " + full + " over library limit" : "");
const choose = (window as Window & { showDirectoryPicker?: Picker })
  .showDirectoryPicker;
export async function decoded(file: Blob, limit = 48_000_000) {
  const format = await imageFormat(file);
  if (!format || !(await previewable(file, "image/" + format))) throw Error();
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    if (img.naturalWidth * img.naturalHeight > limit) throw Error();
    return { img, format };
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function sticker(f: File): Promise<Sticker> {
  if (!f.size || f.size > STICKER_LIMIT) throw Error();
  const { format } = await decoded(f, 4_000_000);
  if (format === "jpeg") throw Error();
  // Copy selected bytes into IndexedDB, independent of later source-file access.
  const data = await f.arrayBuffer();
  return {
    id: await digest(data),
    file: new Blob([data], { type: "image/" + format }),
    name: safeName(f.name),
    favorite: false,
    recent: 0,
  };
}
export function useLibrary() {
  const [linked, display] = useState<Sticker[]>([]);
  const [items, show] = useState<Sticker[]>([]);
  const [notice, tell] = useState("");
  const [sync, enabled] = useState<Folder>();
  const [scanning, busy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const alive = useRef(false);
  async function refresh() {
    const [library, config] = await Promise.all([list(), folder()]);
    if (alive.current) {
      show(library);
      enabled(config);
    }
    return config;
  }
  async function modify(id: string, action: "favorite" | "remove" | "recent") {
    try {
      await update<Sticker[]>(
        "stickers",
        (all) =>
          (all || []).flatMap((s) =>
            s.id !== id
              ? [s]
              : action === "remove"
                ? []
                : [
                    action === "recent"
                      ? { ...s, recent: Date.now() }
                      : { ...s, favorite: !s.favorite },
                  ],
          ),
        store(),
      );
      await refresh();
    } catch {
      tell("Couldn’t change the local sticker library. Check storage.");
    }
  }
  async function ingest(files: File[], signal: AbortSignal) {
    let n = 0,
      dup = 0,
      invalid = 0,
      full = 0;
    for (const input of files) {
      signal.throwIfAborted();
      let item: Sticker;
      try {
        item = await sticker(input);
      } catch {
        invalid++;
        continue;
      }
      signal.throwIfAborted();
      await update<Sticker[]>(
        "stickers",
        (saved = []) => {
          if (saved.some((s) => s.id === item.id)) {
            dup++;
            return saved;
          }
          if (
            saved.length >= 120 ||
            saved.reduce((t, s) => t + s.file.size, 0) + item.file.size >
              32 * 1024 * 1024
          ) {
            full++;
            return saved;
          }
          n++;
          return [item, ...saved];
        },
        store(),
      );
    }
    return { n, dup, invalid, full };
  }
  async function run(
    kind: "enable" | "disable" | "manual" | "auto" | "import",
    inputs: File[] = [],
  ) {
    if (operation.current && kind !== "disable") return;
    operation.current?.abort();
    const task = new AbortController();
    operation.current = task;
    busy(true);
    try {
      if (kind === "disable") {
        await del("folder", store());
        display([]);
        enabled(undefined);
        tell("Folder sync off. Saved stickers stay on this device.");
        return;
      }
      if (kind === "import") {
        const count = await ingest(inputs.slice(0, 120), task.signal);
        tell(
          result(
            count.n,
            count.dup,
            count.invalid,
            count.full + Math.max(0, inputs.length - 120),
          ),
        );
        return;
      }
      let config: Folder | undefined;
      if (kind === "enable" && choose) {
        const handle = await choose.call(window);
        display([]);
        task.signal.throwIfAborted();
        config = { id: crypto.randomUUID(), handle, seen: [] };
        await set("folder", config, store());
      } else config = await folder();
      if (!config) return;
      const handle = config.handle;
      let permission = await handle.queryPermission({ mode: "read" });
      if (permission !== "granted" && kind === "manual")
        permission = await handle.requestPermission({ mode: "read" });
      if (permission !== "granted") {
        display([]);
        tell(
          "Folder access lost. Refresh to allow access or import selected files.",
        );
        return;
      }
      // Keep only browser file references. Never copy a linked folder into IndexedDB.
      const next: Sticker[] = [];
      const known = new Set(config.seen);
      let added = 0;
      for await (const [name, entry] of handle.entries()) {
        task.signal.throwIfAborted();
        if (entry.kind !== "file" || !/\.webp$/i.test(name)) continue;
        try {
          const file = await entry.getFile();
          if (!file.size || file.size > STICKER_LIMIT) continue;
          const id = JSON.stringify([name, file.lastModified, file.size]);
          if (!known.has(id)) added++;
          next.push({
            id,
            name: safeName(name),
            file,
            linked: true,
            favorite: false,
            recent: 0,
          });
        } catch {
          /* File removed during scan. */
        }
      }
      task.signal.throwIfAborted();
      if ((await folder())?.id !== config.id) return;
      await set(
        "folder",
        { ...config, seen: next.map((item) => item.id) },
        store(),
      );
      if (task.signal.aborted) return;
      display(
        next.sort(
          (a, b) =>
            (b.file as File).lastModified - (a.file as File).lastModified,
        ),
      );
      tell(kind === "manual" ? "Folder checked · " + added + " added" : "");
    } catch (e) {
      if (!task.signal.aborted)
        tell(
          e instanceof DOMException && e.name === "AbortError"
            ? "Selection canceled."
            : "Sticker access failed. Check folder access or storage and try manual import.",
        );
    } finally {
      if (operation.current === task) {
        operation.current = null;
        busy(false);
        await refresh().catch(() => tell("Local sticker storage unavailable."));
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    const check = () => {
      if (!document.hidden) void run("auto");
    };
    check();
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      alive.current = false;
      operation.current?.abort();
      operation.current = null;
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return {
    items: [...items, ...linked],
    notice,
    sync,
    scanning,
    modify,
    run,
    supported: typeof choose === "function",
  };
}
