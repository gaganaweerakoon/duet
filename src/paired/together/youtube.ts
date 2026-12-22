import { record } from "./events";

export const videoId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{11}$/.test(value);
export function parseSong(input: string) {
  const raw = input.trim();
  if (
    raw.length > 512 ||
    !/^https:\/\/music\.youtube\.com\/watch\?[^\s#\\]+$/.test(raw)
  )
    return;
  const params = new URL(raw).searchParams;
  if (
    [...params.keys()].some((k) => k !== "v" && k !== "si") ||
    params.getAll("v").length !== 1 ||
    params.getAll("si").length > 1
  )
    return;
  const id = params.get("v");
  const si = params.get("si");
  if (videoId(id) && (!si || /^[\w-]{1,128}$/.test(si))) return id;
}
export type Info = { title: string; artist: string };
export function metadata(data: unknown): Info | undefined {
  if (!record(data)) return;
  const title =
    typeof data.title === "string" ? data.title.trim().slice(0, 200) : "";
  const artist =
    typeof data.author_name === "string"
      ? data.author_name
      : typeof data.author === "string"
        ? data.author
        : "";
  if (
    data.isLive === true ||
    data.isLiveContent === true ||
    data.isPremiere === true ||
    data.liveBroadcastContent === "live" ||
    data.liveBroadcastContent === "upcoming" ||
    /\b(live streams?|livestreams?|live now|live radio|premiere starts|live broadcast|live news)\b|🔴|24\s*\/\s*7/i.test(
      title,
    )
  )
    throw Error("Live streams and premieres can’t be shared here.");
  if (
    (data.categoryId != null && String(data.categoryId) !== "10") ||
    /\b(podcast|tutorial|episode|interview|walkthrough|unboxing|gameplay|documentary|vlog|trailer|news briefing|full movie|how to make)\b/i.test(
      title,
    )
  )
    throw Error("This looks like a non-music video. Choose a song.");
  if (title)
    return { title, artist: artist.slice(0, 120).replace(/ - Topic$/, "") };
}

// Use only official YouTube endpoints. oEmbed provides display metadata,
// not a catalog genre guarantee. Never trust its returned HTML or image URL.
async function inspect(id: string, signal: AbortSignal) {
  const url = new URL("https://www.youtube.com/oembed");
  url.searchParams.set("url", "https://www.youtube.com/watch?v=" + id);
  url.searchParams.set("format", "json");
  const result = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  }).catch(() => null);
  if (result?.status === 404 || result?.status === 401)
    throw Error("This video is private or unavailable.");
  if (!result?.ok) return;
  const data: unknown = await result.json().catch(() => null);
  return metadata(data);
}
export type Player = {
  getPlayerState(): number;
  getCurrentTime(): number;
  getDuration(): number;
  getVideoData?(): unknown;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  destroy(): void;
};
type YT = {
  Player: new (
    element: HTMLElement,
    options: Record<string, unknown>,
  ) => Player;
};
type Api = Window & { YT?: YT; onYouTubeIframeAPIReady?: () => void };
const unavailable =
  "YouTube didn’t load. Check your connection or content settings and retry.";
function load(signal: AbortSignal): Promise<YT> {
  const api = window as Api;
  if (api.YT?.Player) return Promise.resolve(api.YT);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const previous = api.onYouTubeIframeAPIReady;
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      if (api.onYouTubeIframeAPIReady === ready)
        api.onYouTubeIframeAPIReady = previous;
      script.onerror = null;
      script.remove();
    };
    const abort = () => {
      cleanup();
      reject(Error(unavailable));
    };
    const ready = () => {
      cleanup();
      if (api.YT?.Player) resolve(api.YT);
      else reject(Error(unavailable));
      previous?.();
    };
    api.onYouTubeIframeAPIReady = ready;
    signal.addEventListener("abort", abort, { once: true });
    script.onerror = abort;
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
}

export function mountPlayer(
  host: HTMLElement,
  id: string,
  handlers: {
    info: (info: Info) => void;
    ready: (player: Player) => void;
    state: (code: number) => void;
    blocked: () => void;
    error: (message: string) => void;
  },
) {
  const controller = new AbortController();
  const { signal } = controller;
  let player: Player | undefined;
  const timer = window.setTimeout(() => fail(unavailable), 18000);
  const dispose = () => {
    clearTimeout(timer);
    controller.abort();
    try {
      player?.destroy();
    } catch {
      /* The remote frame may already have gone away. */
    }
    player = undefined;
    host.replaceChildren();
  };
  function fail(message: string) {
    if (signal.aborted) return;
    dispose();
    handlers.error(message);
  }
  function check(p: Player) {
    if (signal.aborted) return false;
    try {
      const data = p.getVideoData?.();
      if (record(data) && data.video_id && data.video_id !== id) {
        fail("The player changed videos. Share a new song link.");
        return false;
      }
      const info = metadata(data);
      if (info) handlers.info(info);
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : unavailable);
      return false;
    }
  }
  async function start() {
    const info = await inspect(id, signal);
    if (signal.aborted) return;
    if (info) handlers.info(info);
    const YT = await load(signal);
    if (signal.aborted) return;
    // Use the documented existing-iframe form. The Worker defaults to
    // no-referrer, but YouTube needs the embedding site to identify itself.
    // Send only our origin, never an invitation path or query.
    const node = document.createElement("iframe");
    const url = new URL("https://www.youtube.com/embed/" + id);
    url.search = new URLSearchParams({
      enablejsapi: "1",
      playsinline: "1",
      origin: location.origin,
      controls: "1",
      autoplay: "0",
      rel: "0",
    }).toString();
    node.title = "YouTube music player";
    node.referrerPolicy = "strict-origin";
    node.allow = "autoplay; encrypted-media; fullscreen";
    node.allowFullscreen = true;
    node.src = url.href;
    host.replaceChildren(node);
    player = new YT.Player(node, {
      events: {
        onReady: ({ target }: { target: Player }) => {
          if (!check(target)) return;
          window.clearTimeout(timer);
          handlers.ready(target);
        },
        onAutoplayBlocked: () => {
          if (!signal.aborted) handlers.blocked();
        },
        onStateChange: ({ target, data }: { target: Player; data: number }) => {
          if (check(target)) handlers.state(data);
        },
        onError: ({ data }: { data: number }) =>
          fail(
            data === 153
              ? "YouTube needs a valid site referrer. Check the site settings."
              : data === 101 || data === 150
                ? "The owner doesn’t allow embedded playback."
                : data === 100
                  ? "This video is private or unavailable."
                  : "YouTube couldn’t play this song. Try another link.",
          ),
      },
    });
  }
  void start().catch((e) => fail(e instanceof Error ? e.message : unavailable));
  return dispose;
}
