import { useMemo, type ReactNode } from "react";
import {
  ChevronRight,
  Phone,
  MessageCircle,
  PhoneIncoming,
  PhoneOutgoing,
} from "lucide-react";
import type { Session, Features, EventItem } from "./contract";
import { Avatar, record, type Person } from "./Profile";

function stamp(at: number) {
  if (!Number.isSafeInteger(at) || at < 0 || at > 8640000000000000) return "";
  const date = new Date(at);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Pair replaces changed items and reuses the rest across ordered snapshots.
// Cache only Chat's visibility decision, never the message or a copy of its data.
const visible = new WeakMap<EventItem, boolean>();
function isMessage(item: EventItem, preview: Features["preview"]) {
  if (!preview || !["message", "file", "sticker"].includes(item.kind))
    return false;
  const cached = visible.get(item);
  if (cached !== undefined) return cached;
  const valid = !!preview([item]);
  visible.set(item, valid);
  return valid;
}

// Derive badges from actual read receipts, never from visiting a tab.
export function inbox(events: EventItem[], preview?: Features["preview"]) {
  const pending = new Set<string>();
  const tokens = new Set<string>();
  let latest: EventItem | undefined;
  const summary = preview?.(events);
  for (const item of events) {
    const d = item.data;
    if (!record(d)) continue;
    if (isMessage(item, preview)) {
      // A scheduled send can be replayed under a new event ID. Match the
      // chat timeline's author-scoped token before counting it again.
      if (
        typeof d.token === "string" &&
        /^[a-zA-Z0-9_.:-]{1,180}$/.test(d.token)
      ) {
        const token = item.own + ":" + d.token;
        if (tokens.has(token)) continue;
        tokens.add(token);
      }
      if (!item.own && !item.failed) pending.add(item.id);
      latest = item;
    }
    if (
      item.kind === "receipt" &&
      item.own &&
      !item.failed &&
      d.state === "read" &&
      Array.isArray(d.ids) &&
      d.ids.length <= 64
    ) {
      for (const id of d.ids) if (typeof id === "string") pending.delete(id);
    }
    if (
      item.kind === "delete" &&
      !item.own &&
      !item.failed &&
      typeof d.target === "string"
    )
      pending.delete(d.target);
  }
  return {
    unread: pending.size,
    when: latest ? stamp(latest.at) : "",
    snippet: typeof summary === "string" ? summary : "",
  };
}
export function Thread({
  partner,
  mood,
  open,
  pair,
  preview,
  calls,
  presence,
}: {
  partner: Person;
  mood: ReactNode;
  open: () => void;
  pair: Session;
  preview?: Features["preview"];
  calls: boolean;
  presence: string;
}) {
  const { unread, when, snippet } = useMemo(
    () => inbox(pair.events, preview),
    [pair.events, preview],
  );
  return (
    <>
      {!calls && <h2>Chats</h2>}
      <div className="d-row d-thread">
        <span className="d-face">
          <Avatar user={partner} />
          {mood}
        </span>
        <span className="d-grow">
          <button
            data-return="partner-chat"
            className="d-open"
            onClick={open}
            aria-describedby="duet-preview"
          >
            <strong>
              <span className="sr-only">Chat with </span>
              <bdi>{partner.name}</bdi>
            </strong>
          </button>
          <span id="duet-preview" className="d-snippet" dir="auto">
            {calls ? presence : snippet || "Start your conversation"}
            {!calls && unread > 0 && (
              <span className="sr-only"> · {unread} unread</span>
            )}
          </span>
        </span>
        {!calls && snippet ? (
          <span className="d-meta">
            <time>{when}</time>
            {unread > 0 && (
              <span className="d-count" aria-label={unread + " unread"}>
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </span>
        ) : (
          <ChevronRight size={18} />
        )}
      </div>
      {calls ? (
        <History events={pair.events} />
      ) : (
        !snippet && (
          <div className="d-quiet">
            <MessageCircle />
            <p>Send your first message</p>
            <span>Open your chat to say hello.</span>
          </div>
        )
      )}
    </>
  );
}

const outcomes = new Map([
  ["ended", "Ended"],
  ["declined", "Declined"],
  ["canceled", "Canceled"],
  ["missed", "Missed"],
  ["busy", "Busy"],
  ["failed", "Failed"],
]);
export function callsOf(events: EventItem[]) {
  const seen = new Set<string>();
  const calls = [];
  for (const item of events) {
    const d = item.data;
    if (
      item.kind !== "callLog" ||
      item.failed ||
      !record(d) ||
      typeof d.video !== "boolean" ||
      typeof d.id !== "string" ||
      !d.id ||
      d.id.length > 180 ||
      seen.has(d.id) ||
      typeof d.outcome !== "string" ||
      !outcomes.has(d.outcome) ||
      typeof d.seconds !== "number" ||
      !Number.isSafeInteger(d.seconds) ||
      d.seconds < 0 ||
      d.seconds > 864000
    )
      continue;
    seen.add(d.id);
    const direction = item.own ? "Outgoing" : "Incoming";
    const label =
      d.outcome === "ended" && d.seconds > 0
        ? Math.floor(d.seconds / 60) +
          ":" +
          String(d.seconds % 60).padStart(2, "0")
        : outcomes.get(d.outcome);
    calls.push({
      item,
      video: d.video,
      description: direction + " · " + label,
    });
  }
  return calls.reverse();
}
function History({ events }: { events: EventItem[] }) {
  const calls = callsOf(events);
  if (!calls.length)
    return (
      <div className="d-quiet">
        <Phone />
        <p>No calls yet</p>
        <span>Your call history will appear here.</span>
      </div>
    );
  return (
    <>
      <h2>Recent calls</h2>
      {calls.map(({ item, video, description }) => (
        <div className="d-row" key={item.id}>
          {item.own ? <PhoneOutgoing /> : <PhoneIncoming />}
          <span className="d-grow">
            <strong>{video ? "Video call" : "Voice call"}</strong>
            <span className="d-snippet">{description}</span>
          </span>
          <time>{stamp(item.at)}</time>
        </div>
      ))}
    </>
  );
}
