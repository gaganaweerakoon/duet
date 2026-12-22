import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { bytes, useLocalURL } from "../../media-calls/local";
import { AUTO_LIMIT, retrieve, type FileData } from "./files";
import type { Pair, Row } from "./model";

export function Player({
  file,
  kind,
  circle = false,
  download = true,
  name,
}: {
  file: Blob;
  kind: string;
  circle?: boolean;
  download?: boolean;
  name: string;
}) {
  const url = useLocalURL(file);
  const [error, fail] = useState(false);
  if (!url) return null;
  return (
    <>
      {error ? (
        <p className="dc-hint">This file couldn’t be previewed.</p>
      ) : kind === "photo" || kind === "sticker" ? (
        <img
          alt={kind === "sticker" ? "Sticker" : name}
          className={kind === "sticker" ? "dc-sticker" : "dc-photo"}
          src={url}
          onError={() => fail(true)}
        />
      ) : kind === "video" ? (
        <video
          aria-label={circle ? "Video message" : "Video"}
          className={circle ? "dc-circle" : "dc-photo"}
          controls
          playsInline
          preload="metadata"
          src={url}
          onError={() => fail(true)}
        />
      ) : kind === "audio" || kind === "voice" ? (
        <audio
          aria-label={kind === "voice" ? "Voice message" : "Audio"}
          controls
          src={url}
          preload="metadata"
          onError={() => fail(true)}
        />
      ) : null}
      {download && kind !== "sticker" && (
        <a className="dc-download" href={url} download={name}>
          Download {name}
        </a>
      )}
    </>
  );
}
export function FileCard({
  pair,
  row,
  active,
}: {
  pair: Pair;
  row: Row;
  active: boolean;
}) {
  const data = row.file!;
  const auto = data.kind !== "document" && data.size <= AUTO_LIMIT;
  const root = useRef<HTMLDivElement>(null);
  const [visible, see] = useState(false);
  const [file, save] = useState<Blob>();
  const [phase, show] = useState<"idle" | "loading" | "failed" | "cancelled">(
    "idle",
  );
  const [decisionError, warn] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(pair);
  latest.current = pair;
  const transfer = useRef(data);
  useEffect(() => {
    if (!active) return;
    const observer = new IntersectionObserver(
      (entries) => see(entries[0].isIntersecting),
      { rootMargin: "250px" },
    );
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, [active]);
  useEffect(() => {
    if (!active) {
      show("idle");
      save(undefined);
    }
    return () => controller.current?.abort();
  }, [active]);
  function decision(state: "accepted" | "declined") {
    warn(false);
    void latest.current
      .send("fileDecision", { target: row.id, state })
      .catch(() => warn(true));
  }
  async function load(manual: boolean) {
    if (controller.current && !controller.current.signal.aborted) return;
    const request = new AbortController();
    controller.current = request;
    show("loading");
    try {
      const blob = await retrieve(
        latest.current,
        transfer.current,
        request.signal,
      );
      if (request.signal.aborted) return;
      save(blob);
      show("idle");
      if (manual && !row.own && row.decision !== "accepted")
        decision("accepted");
    } catch {
      if (!request.signal.aborted) show("failed");
    } finally {
      if (controller.current === request) controller.current = null;
    }
  }
  useEffect(() => {
    if (
      active &&
      visible &&
      auto &&
      !file &&
      phase === "idle" &&
      pair.connected &&
      row.decision !== "declined" &&
      !row.failed
    )
      void load(false);
  }, [
    active,
    visible,
    auto,
    file,
    phase,
    pair.connected,
    row.decision,
    row.failed,
  ]);
  useEffect(() => {
    if (visible || !file) return;
    const timer = setTimeout(() => save(undefined), 15000);
    return () => clearTimeout(timer);
  }, [visible, file]);
  const consent = !row.own && !auto && row.decision !== "accepted";
  return (
    <div ref={root} className="dc-media">
      {data.kind !== "sticker" && (
        <p className="dc-hint">
          {data.circle ? "Video message" : data.name} · {bytes(data.size)} ·{" "}
          {data.mime}
          {data.lossy ? " · Lossy High" : ""}
        </p>
      )}
      {row.own && row.decision && <small>Partner {row.decision}</small>}
      {file ? (
        <Player file={file} {...data} />
      ) : phase === "loading" ? (
        <button
          className="dc-download"
          onClick={() => {
            controller.current?.abort();
            show("cancelled");
          }}
        >
          Cancel download
        </button>
      ) : (
        <>
          {phase === "failed" && (
            <p className="dc-hint">
              Unavailable, expired or damaged. Check your connection.
            </p>
          )}
          {row.decision === "declined" && !row.own && <p>Declined</p>}
          {!pair.connected ? (
            <p className="dc-hint">Reconnect to download</p>
          ) : auto && phase === "idle" && row.decision !== "declined" ? (
            <span className="dc-hint">
              {data.kind === "sticker" ? "Sticker" : "Media"}
            </span>
          ) : (
            <div className="dc-flex flex-wrap gap-1">
              <Button variant="outline" onClick={() => void load(true)}>
                {phase === "failed"
                  ? "Retry download"
                  : consent
                    ? "Accept file"
                    : "Open file"}
              </Button>
              {consent && row.decision !== "declined" && (
                <Button variant="outline" onClick={() => decision("declined")}>
                  Decline
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {decisionError && <p role="alert">Couldn’t share your decision.</p>}
    </div>
  );
}
