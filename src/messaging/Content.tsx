import { useState, type RefObject } from "react";
import {
  ArrowUpRight,
  CircleDot,
  FileText,
  Headphones,
  Phone,
  Play,
  FileWarning,
} from "lucide-react";
import { Wave } from "../common";
import {
  clock,
  picture,
  summary,
  useMediaSource,
  type Msg,
  type useDuet,
} from "../model";

export function LinkCard({ url }: { url: string }) {
  const [revealed, reveal] = useState("");
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return <div className="link-note">Invalid link · Text only</div>;
  }
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    /[\\\u202a-\u202e\u2066-\u2069]/u.test(url)
  ) {
    return <div className="link-note">Unsafe link · Text only</div>;
  }
  const sample = u.origin === "https://unsplash.com";
  return (
    <div className="mt-2 overflow-hidden bg-card/65 rounded-[11px]">
      {sample || revealed === u.href ? (
        <a
          href={u.href}
          target="_blank"
          rel="noreferrer noopener"
          className="block"
        >
          {sample && (
            <img
              alt=""
              src={picture("forest")}
              className="w-full h-28 object-cover"
            />
          )}
          <span className="p-2 flex gap-2 items-center font-semibold text-sm">
            <bdi className="min-w-0">
              {sample ? "Unsplash · Beautiful free images" : u.host}
            </bdi>
            <ArrowUpRight size={16} className="shrink-0" />
          </span>
          <span className="block px-2 pb-2 text-xs text-muted-foreground">
            Opens externally{u.protocol === "http:" && " · Insecure HTTP"}
          </span>
        </a>
      ) : (
        <button
          className="p-2 text-sm text-left font-medium text-primary min-h-12"
          onClick={() => reveal(u.href)}
        >
          Preview <bdi>{u.host}</bdi>
        </button>
      )}
    </div>
  );
}

function Notice({ children }: { children: string }) {
  return (
    <span className="attachment-note">
      <FileWarning size={20} aria-hidden />
      {children}
    </span>
  );
}

export function Content({
  m,
  model,
}: {
  m: Msg;
  model: RefObject<ReturnType<typeof useDuet>>;
}) {
  const { url: src, loading } = useMediaSource(m.opened ? undefined : m.src);
  const [broken, fail] = useState(false);
  const [ready, loaded] = useState(false);
  const video = m.type === "video" || m.type === "round";
  const visual = video || ["photo", "art", "sticker"].includes(m.type);

  if (m.once && m.opened)
    return (
      <button className="once" disabled>
        <CircleDot size={21} />
        Opened
      </button>
    );
  if (m.type === "text" && !m.once)
    return m.text ? null : <Notice>Empty message</Notice>;
  if ((m.type === "call" || m.type === "song") && !m.once) {
    return (
      <button
        className="message-action"
        onClick={() =>
          m.type === "call"
            ? model.current.go("call", { video: m.text.includes("Video") })
            : model.current.go("listen", m.text || m.name)
        }
      >
        {m.type === "song" ? <Headphones /> : <Phone size={18} />}
        <span>{summary(m)}</span>
      </button>
    );
  }
  if (!m.once && m.type === "sticker" && !m.src && m.text)
    return <span className="emoji">{m.text}</span>;
  if (
    (!visual && m.type !== "audio" && m.type !== "file") ||
    (m.once && !visual)
  )
    return <Notice>Unsupported message type</Notice>;
  if (loading)
    return <span className="attachment-note">Loading attachment…</span>;
  if (!src || broken)
    return (
      <Notice>
        {broken
          ? "Cannot play or display this file"
          : "File unavailable on this device"}
      </Notice>
    );
  if (m.once) {
    // Verify local media before consuming the single demo view. The viewer
    // gets the original key and owns a separate object URL for its lifetime.
    return (
      <>
        {video ? (
          <video
            hidden
            muted
            playsInline
            preload="metadata"
            src={src}
            onLoadedMetadata={() => loaded(true)}
            onError={() => fail(true)}
          />
        ) : (
          <img
            hidden
            src={src}
            alt=""
            onLoad={() => loaded(true)}
            onError={() => fail(true)}
          />
        )}
        <button
          className="once"
          aria-label="View once"
          disabled={!ready}
          onClick={() => {
            model.current.edit(m.id, { opened: true, src: undefined });
            model.current.go("viewer", m);
          }}
        >
          <CircleDot size={21} />
          <span>
            {ready ? "View once" : "Checking file…"}
            <small className="block text-muted-foreground">Demo only</small>
          </span>
        </button>
      </>
    );
  }
  if (m.type === "audio")
    return (
      <div onErrorCapture={() => fail(true)}>
        <Wave src={src} duration={m.duration} />
      </div>
    );
  if (m.type === "file")
    return (
      <a download={m.name || "Duet"} href={src} className="message-action">
        <FileText className="text-primary" />
        <span>{m.name || "Download file"}</span>
      </a>
    );
  return (
    <button
      className="media-tile"
      aria-label={"Open " + summary(m)}
      onClick={() => model.current.go("viewer", m)}
    >
      {video ? (
        <>
          <video
            muted
            playsInline
            preload="metadata"
            src={src}
            onError={() => fail(true)}
          />
          <Play fill="white" className="play-overlay" />
          {!!m.duration && (
            <span className="video-time">{clock(m.duration)}</span>
          )}
        </>
      ) : (
        <img
          draggable="false"
          src={src}
          alt={m.text || "Shared image"}
          onError={() => fail(true)}
        />
      )}
    </button>
  );
}
