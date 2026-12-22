import type { DB, Msg } from "../model";

const TYPING = 1400;
const RESPONSE = 3000;

export function pendingFor(m: Msg, now: number) {
  if (m.own && m.type !== "call" && m.type !== "song") {
    return { id: m.id, at: now };
  }
}

function sample(m: Msg): Pick<Msg, "type" | "text" | "src" | "duration"> {
  if (m.type === "audio") {
    return { type: "audio", text: "", src: "/shore.mp3", duration: 18 };
  }
  const text = /love you/i.test(m.text)
    ? "Love you too 💚"
    : /^(hey|hi|hello)\b/i.test(m.text)
      ? "Hi you ☀️"
      : m.type === "photo"
        ? "That’s my new favorite photo 🥹"
        : m.type === "art"
          ? "I’m keeping this one 💚"
          : m.text.endsWith("?")
            ? "Yes! Let’s do it."
            : [
                "That made me smile 💚",
                "Tell me more!",
                "I was just thinking about you",
              ][m.text.length % 3];
  return { type: "text", text };
}

type State = Pick<
  DB,
  "msgs" | "offline" | "schedule" | "pendingReply" | "autorespond"
>;

function deadline(m: Msg) {
  if (!m.own || m.status === "read") return Infinity;
  if (m.status === "queued") return 0;
  return (m.sentAt ?? m.at) + (m.status === "delivered" ? 1650 : 650);
}

// No polling on an idle conversation. Recompute only for delivery inputs.
export function nextEvent(d: State, now: number) {
  const pending = d.pendingReply;
  const target = pending && d.msgs.find((m) => m.id === pending.id);
  if (pending && (!d.autorespond || !target)) return { at: 0 };
  if (d.offline) return { at: Infinity };
  let at = Infinity;
  for (const m of d.schedule) at = Math.min(at, m.scheduled ?? Infinity);
  for (const m of d.msgs) at = Math.min(at, deadline(m));
  if (!pending || !target) return { at };
  if (now < pending.at + TYPING)
    return { at: Math.min(at, pending.at + TYPING) };
  return {
    at: Math.min(at, pending.at + RESPONSE),
    activity: target.type === "audio" ? "Recording…" : "Typing…",
  };
}

// Always reduce the current snapshot, including edits made since the timer
// was armed. The schedule and history move together in one IndexedDB value.
export function reconcile(d: DB, now: number): DB {
  let pendingReply = d.autorespond ? d.pendingReply : undefined;
  if (pendingReply && !d.msgs.some((m) => m.id === pendingReply!.id))
    pendingReply = undefined;
  if (d.offline)
    return pendingReply === d.pendingReply ? d : { ...d, pendingReply };
  let changed = false;
  const msgs = d.msgs.map((m): Msg => {
    if (deadline(m) > now) return m;
    changed = true;
    if (m.status === "queued") {
      if (d.autorespond) pendingReply = pendingFor(m, now) ?? pendingReply;
      return { ...m, sentAt: now, status: "sent" };
    }
    return { ...m, status: m.status === "delivered" ? "read" : "delivered" };
  });
  const due = d.schedule
    .filter((m) => m.scheduled! <= now)
    .sort((a, b) => a.scheduled! - b.scheduled!);
  if (due.length) {
    const ids = new Set(msgs.map((m) => m.id));
    for (const m of due) {
      if (ids.has(m.id)) continue;
      ids.add(m.id);
      msgs.push({ ...m, scheduled: undefined, at: now, status: "sent" });
      if (d.autorespond) pendingReply = pendingFor(m, now) ?? pendingReply;
    }
  }
  if (pendingReply && now >= pendingReply.at + RESPONSE) {
    const target = msgs.find((m) => m.id === pendingReply!.id);
    if (target)
      msgs.push({
        id: "response-" + target.id,
        own: false,
        at: now,
        ...sample(target),
      });
    pendingReply = undefined;
    changed = true;
  }
  if (!changed && !due.length && pendingReply === d.pendingReply) return d;
  return {
    ...d,
    msgs,
    pendingReply,
    schedule: due.length
      ? d.schedule.filter((m) => !due.includes(m))
      : d.schedule,
  };
}
