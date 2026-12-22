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

// Derive badges from actual read receipts, never from visiting a tab.
export function inbox(events: EventItem[], preview?: Features["preview"]) {
  const pending = new Set<string>();
  let latest: EventItem | undefined;
  const summary = preview?.(events);
  for (const item of events) {
    const d = item.data;
    if (!record(d)) continue;
    if (
      ["message", "file", "sticker"].includes(item.kind) &&
      preview?.([item])
    ) {
      if (!item.own && !item.failed) pending.add(item.id);
      latest = item;
    }
    if (
      item.kind === "receipt" &&
      item.own &&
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
      <button
        data-return="partner-chat"
        className="d-row d-thread"
        onClick={open}
        aria-label={"Chat with " + partner.name}
        aria-describedby="duet-preview"
      >
        <span className="d-face">
          <Avatar user={partner} />
          {mood}
        </span>
        <span className="d-grow">
          <strong dir="auto">{partner.name}</strong>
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
      </button>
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

function History({ events }: { events: EventItem[] }) {
  const calls = events.filter(
    (item) =>
      item.kind === "callLog" &&
      !item.failed &&
      record(item.data) &&
      typeof item.data.video === "boolean",
  );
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
      {calls
        .slice()
        .reverse()
        .map((item) => {
          if (!record(item.data)) return null;
          return (
            <div className="d-row" key={item.id}>
              {item.own ? (
                <PhoneOutgoing aria-label="Outgoing" />
              ) : (
                <PhoneIncoming aria-label="Incoming" />
              )}
              <span className="d-grow">
                {item.data.video ? "Video call" : "Voice call"}
              </span>
              <time>{stamp(item.at)}</time>
            </div>
          );
        })}
    </>
  );
}
