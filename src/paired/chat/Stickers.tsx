import { useEffect, useLayoutEffect, useState, useRef } from "react";
import {
  Star,
  Trash2,
  RotateCw,
  Download,
  Camera,
  ImagePlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocalURL } from "../../media-calls/local";
import { Icon } from "./ui";
import { decoded, type Sticker, type useLibrary } from "./library";
import { share, fileLimit } from "./files";
import type { Pair } from "./model";
type Library = ReturnType<typeof useLibrary>;
function Tile({
  item,
  send,
  library,
  disabled,
}: {
  item: Sticker;
  send: () => void;
  library: Library;
  disabled: boolean;
}) {
  const url = useLocalURL(item.file);
  return (
    <li>
      <button
        className="dc-tile"
        aria-label={"Send sticker " + item.name}
        onClick={send}
        disabled={disabled}
      >
        {url && <img alt="" src={url} loading="lazy" />}
      </button>
      {!item.linked && (
        <div className="dc-flex justify-center">
          <Icon
            label={item.favorite ? "Unfavorite sticker" : "Favorite sticker"}
            icon={Star}
            fill={item.favorite}
            onClick={() => void library.modify(item.id, "favorite")}
          />
          <Icon
            label="Remove sticker"
            icon={Trash2}
            onClick={() => void library.modify(item.id, "remove")}
          />
        </div>
      )}
    </li>
  );
}
function Editor({
  img,
  library,
  close,
}: {
  img: HTMLImageElement;
  library: Library;
  close: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [turn, rotate] = useState(0),
    [zoom, scale] = useState(1),
    [x, panX] = useState(0),
    [y, panY] = useState(0),
    [caption, write] = useState("");
  const [output, save] = useState<File>(),
    [error, fail] = useState("");
  const url = useLocalURL(output);
  useLayoutEffect(() => {
    const el = canvas.current!,
      c = el.getContext("2d");
    if (!c) {
      fail("Canvas unavailable here.");
      return;
    }
    save(undefined);
    fail("");
    const ratio = (512 / Math.min(img.naturalWidth, img.naturalHeight)) * zoom;
    const w = img.naturalWidth * ratio,
      h = img.naturalHeight * ratio;
    c.clearRect(0, 0, 512, 512);
    c.save();
    c.translate(
      256 + (x * ((turn % 2 ? h : w) - 512)) / 2,
      256 + (y * ((turn % 2 ? w : h) - 512)) / 2,
    );
    c.rotate((turn * Math.PI) / 2);
    c.imageSmoothingQuality = "high";
    c.drawImage(img, -w / 2, -h / 2, w, h);
    c.restore();
    if (caption.trim()) {
      c.font = "bold 54px sans-serif";
      c.textAlign = "center";
      c.lineJoin = "round";
      c.lineWidth = 10;
      c.strokeStyle = "#101914";
      c.fillStyle = "white";
      c.strokeText(caption, 256, 464, 460);
      c.fillText(caption, 256, 464, 460);
    }
    let active = true;
    const t = setTimeout(
      () =>
        el.toBlob(
          (blob) => {
            if (!active) return;
            if (!blob || blob.type !== "image/webp") {
              fail("WebP encoding is unavailable in this browser.");
              return;
            }
            save(
              new File([blob], "Custom sticker.webp", { type: "image/webp" }),
            );
          },
          "image/webp",
          0.92,
        ),
      120,
    );
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [img, turn, zoom, x, y, caption]);
  return (
    <>
      <canvas
        ref={canvas}
        width={512}
        height={512}
        className="dc-crop"
        aria-label="Sticker preview"
      />
      <div className="dc-flex gap-2">
        <Icon
          icon={RotateCw}
          label="Rotate clockwise"
          onClick={() => rotate((t) => (t + 1) % 4)}
        />
        <input
          className="dc-field"
          value={caption}
          onChange={(e) => write(e.target.value)}
          maxLength={50}
          placeholder="Optional text"
          aria-label="Sticker text"
        />
      </div>
      {(
        [
          ["Crop zoom", zoom, scale],
          ["Horizontal", x, panX],
          ["Vertical", y, panY],
        ] as const
      ).map(([name, val, fn], i) => (
        <label key={name} className="dc-flex gap-3 text-sm">
          {name}
          <input
            className="flex-1 min-w-0 accent-primary h-8"
            type="range"
            min={i ? -1 : 1}
            max={i ? 1 : 4}
            step={0.02}
            value={val}
            onChange={(e) => fn(+e.target.value)}
          />
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <Button
        disabled={!output || library.scanning}
        onClick={async () => {
          if (output) {
            await library.run("import", [output]);
            close();
          }
        }}
      >
        Save sticker
      </Button>
      {url && (
        <a className="dc-download gap-2" href={url} download="Sticker.webp">
          <Download size={18} />
          Export WebP
        </a>
      )}
      <Button variant="outline" onClick={close}>
        Cancel edit
      </Button>
    </>
  );
}
export function Stickers({
  pair,
  reply,
  done,
  library,
  inCall,
}: {
  pair: Pair;
  reply: string;
  done: () => void;
  library: Library;
  inCall: boolean;
}) {
  const source = useRef<HTMLInputElement>(null),
    files = useRef<HTMLInputElement>(null);
  const [img, open] = useState<HTMLImageElement>(),
    [busy, work] = useState(""),
    [error, fail] = useState("");
  const [tab, select] = useState("All");
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  const { items, notice, sync, scanning, supported } = library;
  useEffect(() => {
    void library.run("auto");
  }, []);
  const [limit, more] = useState(60);
  const view =
    tab === "WhatsApp"
      ? items.filter((item) => item.linked)
      : tab === "All"
        ? items
        : tab === "Recents"
          ? items
              .filter((s) => s.recent)
              .sort((a, b) => b.recent - a.recent)
              .slice(0, 18)
          : items.filter((s) => s.favorite);
  async function handle(input: Sticker | File) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    work(input instanceof File ? "Opening image…" : "Sending sticker…");
    fail("");
    try {
      if (input instanceof File) {
        if (input.size > fileLimit) throw Error();
        const { img, format } = await decoded(input);
        if (format === "webp") {
          const head = new Uint8Array(await input.slice(0, 21).arrayBuffer());
          if (
            String.fromCharCode(...head.slice(12, 16)) === "VP8X" &&
            head[20] & 2
          ) {
            if (!controller.signal.aborted)
              fail("Use Import stickers to keep this WebP animated.");
            return;
          }
        }
        if (!controller.signal.aborted) open(img);
      } else {
        await share(
          pair,
          { kind: "sticker", name: input.name, file: input.file },
          controller.signal,
          reply,
          () => work("Sending…"),
        );
        if (!input.linked) await library.modify(input.id, "recent");
        if (!controller.signal.aborted) done();
      }
    } catch {
      if (!controller.signal.aborted)
        fail(
          input instanceof File
            ? "Choose a readable image up to 16 MiB."
            : "Sticker couldn’t send. Check network and shared storage.",
        );
    } finally {
      operation.current = null;
      work("");
    }
  }
  function create(camera: boolean) {
    const el = source.current!;
    el.value = "";
    if (camera) el.setAttribute("capture", "environment");
    else el.removeAttribute("capture");
    el.click();
  }
  if (img)
    return (
      <Editor
        img={img}
        library={library}
        close={() => {
          open(undefined);
          select("All");
        }}
      />
    );
  return (
    <>
      <input
        hidden
        type="file"
        ref={source}
        aria-label="Sticker source"
        accept="image/jpeg,image/webp,image/png"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handle(f);
        }}
      />
      <input
        hidden
        type="file"
        ref={files}
        aria-label="Sticker files"
        multiple
        accept="image/webp,image/png,image/gif,.webp"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          if (list.length) void library.run("import", list);
        }}
      />
      <div className="dc-flex gap-2 flex-wrap">
        {["All", "WhatsApp", "Recents", "Favorites"].map((label) => (
          <button
            key={label}
            aria-pressed={label === tab}
            className="dc-tab"
            onClick={() => select(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {busy === "Sending…" ? (
        <p role="status">{busy}</p>
      ) : (
        busy && (
          <Button variant="outline" onClick={() => operation.current?.abort()}>
            {busy} Cancel
          </Button>
        )
      )}
      {error && <p role="alert">{error}</p>}
      {!pair.connected && (
        <p className="dc-hint">Reconnect to send stickers.</p>
      )}
      {view.length ? (
        <ul className="dc-tiles">
          {view.slice(0, limit).map((item) => (
            <Tile
              key={item.id}
              item={item}
              library={library}
              send={() => void handle(item)}
              disabled={!!busy || !pair.connected}
            />
          ))}
        </ul>
      ) : (
        <p className="dc-hint">
          {tab === "All"
            ? "Create a sticker or import your own."
            : "Nothing here yet."}
        </p>
      )}
      <div className="dc-flex gap-2">
        <Button
          className="flex-1"
          onClick={() => create(false)}
          disabled={!!busy}
        >
          <ImagePlus />
          Create sticker
        </Button>
        <Icon
          label="Create from camera"
          icon={Camera}
          onClick={() => create(true)}
          disabled={inCall || !!busy}
        />
      </div>
      <Button
        variant="secondary"
        disabled={scanning}
        onClick={() => {
          files.current!.value = "";
          files.current!.click();
        }}
      >
        Import stickers
      </Button>
      <p className="dc-hint">
        Choose multiple WebP, PNG or GIF files. Animation is preserved. Up to 2
        MiB each, 120 stickers and 32 MiB on this device.
      </p>
      {scanning ? (
        <p role="status">Checking stickers…</p>
      ) : (
        notice && <p role="status">{notice}</p>
      )}
      <div className="dc-box">
        {view.length > limit && (
          <Button variant="outline" onClick={() => more(limit + 60)}>
            Show more stickers
          </Button>
        )}
        <b>WhatsApp stickers</b>
        {sync ? (
          <>
            <p className="dc-hint">
              Selected folder · {sync.handle.name}. Duet checks this folder on
              opening the tray and when you return to Duet.
            </p>
            <Button
              disabled={scanning}
              onClick={() => void library.run("manual")}
            >
              Refresh folder
            </Button>
            <Button
              variant="outline"
              onClick={() => void library.run("disable")}
            >
              Stop folder sync
            </Button>
          </>
        ) : supported ? (
          <>
            <p className="dc-hint">
              Choose Internal storage → Android → media → com.whatsapp →
              WhatsApp → Media → WhatsApp Stickers. Duet displays WebP files
              directly from this folder. If your phone blocks folders, use
              Import stickers instead.
            </p>
            <Button
              disabled={scanning}
              onClick={() => void library.run("enable")}
            >
              Choose folder and enable sync
            </Button>
          </>
        ) : (
          <p className="dc-hint">
            Folder sync isn’t available in this browser. Use Import stickers to
            select WebP files under Android → media → com.whatsapp → WhatsApp →
            Media → WhatsApp Stickers.
          </p>
        )}
      </div>
    </>
  );
}
