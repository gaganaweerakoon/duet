import type { Peer, Signal } from "../peer";
import { openChannel, type Mode } from "./channel";
import { History } from "./history";
import {
  apply,
  compare,
  empty,
  MAX_QUEUE,
  MAX_ROWS,
  uid,
  validText,
  type Frame,
  type Job,
  type Operation,
  type Post,
  type Row,
  type Thread,
} from "./protocol";

const ATTEMPTS = 5;
const CONSENT_TIME = 60_000;

export class Conversation {
  thread = empty();
  mode: Mode = "checking";
  online = false;
  warning = "";
  draft = "";
  incoming = "";
  request?: { id: string; thread: Thread; job: Job };
  private listeners = new Set<() => void>();
  private version = 0;
  private clock = 0;
  private peer?: Peer;
  private channel?: ReturnType<typeof openChannel>;
  private seen = new Map<string, "ack" | "reject" | "prior">();
  private grants = new Set<string>();
  private timer = 0;
  private incomingTimer = 0;
  private outgoingTimer = 0;
  private consentIds = new Set<string>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.version;
  notify = () => {
    ++this.version;
    for (const listener of this.listeners) listener();
  };
  history = new History(this.notify);
  get keeping() {
    return this.history.threads.includes(this.thread);
  }
  get archived() {
    return this.history.threads.filter(
      (t) =>
        (!this.online || t !== this.thread) && (t.rows.length || t.jobs.length),
    );
  }
  get connected() {
    return (
      this.online &&
      this.peer?.pc.connectionState === "connected" &&
      navigator.onLine
    );
  }
  private changed() {
    if (this.keeping) void this.history.save();
    this.notify();
  }
  report(text: string) {
    this.warning = text;
    this.notify();
    return false;
  }
  enable() {
    if (!this.keeping && !this.history.enable(this.thread))
      this.report("Unable to save. Check storage or clear old chats first.");
  }

  bind(peer: Peer, stopTyping: () => void) {
    this.disconnect();
    this.draft = "";
    this.thread = empty();
    this.clock = 0;
    this.mode = "checking";
    this.warning = "";
    this.peer = peer;
    this.channel = openChannel(
      peer,
      (f) => {
        if (f.kind === "post") stopTyping();
        this.receive(f);
      },
      (mode) => {
        this.mode = mode;
        this.wake();
      },
      this.wake,
    );
    this.notify();
  }
  opened() {
    this.online = true;
    this.channel?.opened();
    this.wake();
  }
  disconnect() {
    this.online = false;
    this.channel?.close();
    this.channel = undefined;
    this.peer = undefined;
    this.seen.clear();
    this.consentIds.clear();
    window.clearTimeout(this.timer);
    this.resetConsent();
    this.notify();
  }
  clear() {
    if (this.request) this.withdraw();
    if (this.incoming) this.answer(false);
    for (const { op } of this.thread.jobs) {
      if (op.kind === "post" && op.permit)
        this.channel?.send({ kind: "withdraw", id: op.permit });
    }
    this.resetConsent();
    window.clearTimeout(this.timer);
    // Keep only session IDs in the deduplication map until disconnect.
    this.thread = empty();
    this.draft = "";
    this.warning = "";
    this.history.clear();
    this.notify();
  }
  private room() {
    return (
      (this.keeping ? this.history.count : this.thread.rows.length) < MAX_ROWS
    );
  }
  private queue(op: Operation, due = 0, basic = false) {
    if (
      (this.keeping ? this.history.jobs : this.thread.jobs.length) >= MAX_QUEUE
    )
      return this.report("Outbox full. Cancel or finish pending sends first.");
    if (op.kind === "post") {
      if (!this.room())
        return this.report("History full. Clear local data to continue.");
      if (!due)
        this.thread.rows.push({
          id: op.id,
          clock: op.clock,
          own: true,
          at: Date.now(),
          text: op.text,
          reply: op.reply,
          basic,
          status: "queued",
        });
    }
    this.warning = "";
    this.thread.jobs.push({ op, due, next: 0, attempts: 0, basic });
    this.changed();
    this.wake();
    return true;
  }
  post(text: string, reply?: string, due = 0) {
    if (!validText(text)) return this.report("Enter 1–4,000 characters.");
    if (!Number.isFinite(due) || (due !== 0 && due <= Date.now()))
      return this.report("Choose a future time.");
    const basic = this.mode !== "ready";
    if (basic && (reply || due))
      return this.report("This peer needs the Live messaging extension.");
    if (
      reply &&
      !this.thread.rows.some(
        (r) => r.id === reply && !r.deleted && !r.basic && !r.archived,
      )
    )
      return this.report("That message is no longer available.");
    if (!this.online)
      return this.report("Connection closed. Your draft was not sent.");
    return this.queue(
      {
        kind: "post",
        id: uid(),
        clock: ++this.clock,
        text: text.trim(),
        reply,
      },
      due,
      basic,
    );
  }
  change(
    target: string,
    action:
      | { kind: "edit"; text: string }
      | { kind: "delete" }
      | { kind: "pin"; on: boolean }
      | { kind: "reaction"; emoji: string },
  ) {
    const row = this.thread.rows.find((r) => r.id === target);
    if (
      !row ||
      row.deleted ||
      row.basic ||
      row.archived ||
      this.mode !== "ready"
    )
      return this.report("Action unavailable for this message.");
    if (action.kind === "edit" && !validText(action.text))
      return this.report("Enter 1–4,000 characters.");
    if ((action.kind === "edit" || action.kind === "delete") && !row.own)
      return false;
    if (row.own && !["read", "delivered"].includes(row.status!))
      return this.report("Wait for delivery before changing this message.");
    return this.queue({ ...action, target, id: uid(), clock: ++this.clock });
  }
  private row(id: string) {
    return this.thread.rows.find((r) => r.id === id);
  }
  private status(job: Job, status: Row["status"]) {
    const row = this.row(job.op.id);
    if (row) row.status = status;
  }
  private fail(job: Job, reason: string) {
    job.failed = true;
    job.reason = reason;
    this.status(job, "failed");
    this.changed();
  }
  retry(job: Job) {
    if (!this.thread.jobs.includes(job) || job.due > Date.now()) return;
    job.attempts = job.next = 0;
    job.failed = false;
    delete job.reason;
    this.status(job, "queued");
    this.wake();
    this.changed();
  }
  cancel(thread: Thread, job: Job) {
    if (this.request?.job === job) this.withdraw();
    if (this.warning.startsWith("Queued.")) this.warning = "";
    if (thread === this.thread && job.op.kind === "post" && job.op.permit)
      this.channel?.send({ kind: "withdraw", id: job.op.permit });
    thread.jobs = thread.jobs.filter((j) => j !== job);
    if (job.op.kind === "post") {
      const row = thread.rows.find((r) => r.id === job.op.id);
      if (row && job.sent) row.status = "failed";
      else thread.rows = thread.rows.filter((r) => r.id !== job.op.id);
    }
    if (this.history.threads.includes(thread)) void this.history.save();
    this.notify();
  }
  // A single bounded scheduler handles ACK deadlines, backpressure and due
  // posts. The channel on a job never changes, even after a late hello.
  wake = () => {
    window.clearTimeout(this.timer);
    if (!this.online) return;
    this.notify();
    const now = Date.now();
    let next = Infinity;
    for (const job of this.thread.jobs) {
      if (job.failed) continue;
      if (job.due > now) {
        next = Math.min(next, job.due);
        continue;
      }
      if (job.due && job.op.kind === "post") {
        if (!this.room()) {
          this.fail(job, "No space for scheduled message.");
          continue;
        }
        const op = job.op;
        op.clock = ++this.clock;
        job.due = 0;
        this.thread.rows.push({
          id: op.id,
          clock: op.clock,
          own: true,
          at: now,
          text: op.text,
          reply: op.reply,
          status: "queued",
        });
        this.changed();
      }
      if (!this.connected) {
        if (!job.sent) this.status(job, "queued");
        next = Math.min(next, now + 2000);
        continue;
      }
      if (job.next > now) {
        next = Math.min(next, job.next);
        continue;
      }
      if (job.attempts >= ATTEMPTS) {
        this.fail(
          job,
          job.sent
            ? "No acknowledgment. Delivery is uncertain."
            : "Could not send. Your text is still in the outbox.",
        );
        continue;
      }
      this.status(job, "sending");
      job.next = now + Math.min(8000, 800 * 2 ** job.attempts++);
      next = Math.min(next, job.next);
      const op = job.op;
      const sent =
        job.basic && op.kind === "post"
          ? this.peer?.send({ kind: "message", text: op.text, id: op.id })
          : this.channel?.send(op);
      job.sent ||= !!sent;
      this.status(job, job.sent ? "sent" : "queued");
      if (!sent) job.reason = "Waiting for a writable connection";
      else delete job.reason;
      this.changed();
    }
    if (next !== Infinity)
      this.timer = window.setTimeout(
        this.wake,
        Math.max(1, Math.min(next - Date.now(), 2_147_483_647)),
      );
  };
  private receipt(id: string, read = false, basic = false) {
    const job = this.thread.jobs.find((j) => j.op.id === id);
    const row = this.row(id);
    if (job) {
      if (
        !job.sent ||
        !!job.basic !== basic ||
        (read && job.op.kind !== "post")
      )
        return;
      if (job.op.kind !== "post") apply(this.thread, job.op, true);
      this.thread.jobs = this.thread.jobs.filter((j) => j !== job);
    } else if (
      !row?.own ||
      !!row.basic !== basic ||
      row.status === "queued" ||
      row.status === "read" ||
      (!read && row.status === "delivered")
    )
      return;
    if (row?.own && row.status !== "read")
      row.status = read ? "read" : "delivered";
    this.changed();
  }
  basic(peer: Peer, f: Extract<Signal, { kind: "message" | "ack" }>) {
    if (f.kind === "ack") {
      this.receipt(f.id, false, true);
      return;
    }
    const existing = this.row(f.id);
    if (this.seen.has(f.id) && !existing) return;
    if (existing?.own || (existing && !existing.basic)) return;
    if (!existing) {
      if (!this.room() || this.seen.size >= 4096) return;
      this.seen.set(f.id, "reject");
      this.thread.rows.push({
        id: f.id,
        text: f.text,
        at: Date.now(),
        clock: ++this.clock,
        basic: true,
        own: false,
      });
      this.changed();
    }
    peer.send({ kind: "ack", id: f.id });
  }
  markRead(row: Row) {
    if (
      row.basic ||
      row.own ||
      row.deleted ||
      row.readSent ||
      this.row(row.id) !== row
    )
      return true;
    if (!this.channel?.send({ kind: "read", id: row.id })) return false;
    row.readSent = true;
    return true;
  }
  private receive(f: Frame) {
    switch (f.kind) {
      case "hello":
        return;
      case "prior": {
        const job = this.thread.jobs.find((j) => j.op.id === f.id);
        const row = this.row(f.id);
        if (job?.sent && job.op.kind === "post" && job.op.permit && row?.own) {
          row.archived = true;
          this.receipt(f.id);
        }
        return;
      }
      case "ack":
      case "read":
        this.receipt(f.id, f.kind === "read");
        return;
      case "reject": {
        const job = this.thread.jobs.find(
          (j) => j.op.id === f.id && !j.basic && j.sent,
        );
        if (job && !job.failed)
          this.fail(
            job,
            "Peer could not accept this operation. Check the message or storage limit.",
          );
        return;
      }
      case "request":
      case "allow":
      case "decline":
      case "withdraw":
        this.consent(f.kind, f.id);
        return;
    }
    if (!("clock" in f)) return;
    const known = this.seen.get(f.id);
    if (known !== undefined) {
      this.channel?.send({ kind: known, id: f.id });
      if (known === "ack" && this.row(f.id)?.readSent)
        this.channel?.send({ kind: "read", id: f.id });
      return;
    }
    if (
      this.seen.size >= 4096 ||
      f.clock > this.clock + 1_000_000 ||
      this.row(f.id) ||
      this.thread.jobs.some((j) => j.op.id === f.id)
    ) {
      this.channel?.send({ kind: "reject", id: f.id });
      return;
    }
    this.clock = Math.max(this.clock, f.clock);
    let accepted = false;
    if (f.kind === "post") {
      const prior = this.archived
        .flatMap((t) => t.rows)
        .find((r) => r.id === f.id);
      if (f.permit && !this.grants.has(f.permit)) {
        this.channel?.send({ kind: "reject", id: f.id });
        return;
      }
      if (f.permit) this.grants.delete(f.permit);
      // If the original ACK was lost, explicit resumption may refer to a
      // saved copy. Acknowledge its receipt without adding a second row.
      if (prior) {
        if (f.permit && !prior.own && !prior.deleted && prior.text === f.text) {
          this.seen.set(f.id, "prior");
          this.channel?.send({ kind: "prior", id: f.id });
          return;
        }
      } else if (this.room()) {
        const { id, clock, text, reply } = f;
        this.thread.rows.push({
          id,
          clock,
          text,
          reply,
          own: false,
          at: Date.now(),
        });
        this.thread.rows.sort(compare);
        accepted = true;
      }
    } else accepted = apply(this.thread, f, false);
    this.seen.set(f.id, accepted ? "ack" : "reject");
    this.channel?.send({ kind: accepted ? "ack" : "reject", id: f.id });
    if (accepted) this.changed();
  }

  // Consent is ephemeral. Only a fresh random request ID crosses the wire
  // before both users act. No archive, quote, name or text is exchanged.
  ask(thread: Thread, job: Job) {
    if (
      !this.keeping ||
      !!this.history.error ||
      this.history.saving ||
      (job.basic && job.sent) ||
      !this.archived.includes(thread) ||
      !thread.jobs.includes(job) ||
      job.op.kind !== "post" ||
      this.request
    )
      return;
    const id = uid();
    if (!this.channel?.send({ kind: "request", id }))
      return this.report("Could not request consent. Retry while connected.");
    this.request = { id, thread, job };
    this.outgoingTimer = window.setTimeout(() => {
      this.withdraw();
      this.report("Request expired. Nothing was sent.");
    }, CONSENT_TIME);
    this.notify();
  }
  withdraw() {
    if (this.request)
      this.channel?.send({ kind: "withdraw", id: this.request.id });
    this.request = undefined;
    window.clearTimeout(this.outgoingTimer);
    this.notify();
  }
  answer(yes: boolean) {
    if (!this.incoming) return;
    if (
      !this.channel?.send({
        kind: yes ? "allow" : "decline",
        id: this.incoming,
      })
    )
      return this.report("No connection. The request was not answered.");
    if (yes) this.grants.add(this.incoming);
    this.incoming = "";
    window.clearTimeout(this.incomingTimer);
    this.notify();
  }
  private resetConsent() {
    window.clearTimeout(this.incomingTimer);
    window.clearTimeout(this.outgoingTimer);
    this.grants.clear();
    this.incoming = "";
    this.request = undefined;
  }
  private consent(kind: string, id: string) {
    if (kind === "request") {
      if (this.consentIds.has(id)) return;
      if (this.consentIds.size >= 128) {
        this.channel?.send({ kind: "decline", id });
        return;
      }
      this.consentIds.add(id);
      if (this.incoming || this.grants.size >= MAX_QUEUE) {
        this.channel?.send({ kind: "decline", id });
        return;
      }
      this.incoming = id;
      this.incomingTimer = window.setTimeout(() => {
        this.incoming = "";
        this.notify();
      }, CONSENT_TIME);
    } else if (kind === "withdraw") {
      if (this.incoming === id) {
        this.incoming = "";
        window.clearTimeout(this.incomingTimer);
      }
      this.grants.delete(id);
    } else if (this.request?.id === id) {
      const { thread, job } = this.request;
      this.request = undefined;
      window.clearTimeout(this.outgoingTimer);
      if (kind === "decline")
        return this.report(
          "Partner declined. The saved item is still on this device.",
        );
      if (
        job.op.kind !== "post" ||
        !this.keeping ||
        !thread.jobs.includes(job) ||
        this.history.error
      ) {
        this.channel?.send({ kind: "withdraw", id });
        return this.report(
          "Saved send is still locked. Check storage and try again.",
        );
      }
      const op: Post = {
        ...job.op,
        clock: ++this.clock,
        permit: id,
        reply: undefined,
      };
      // Move, never copy, the job in the same stored snapshot. This also
      // frees its place before checking the bounded queue at capacity.
      const oldJobs = thread.jobs,
        oldRows = thread.rows;
      thread.jobs = oldJobs.filter((j) => j !== job);
      thread.rows = oldRows.filter((r) => r.id !== op.id);
      if (!this.queue(op, job.due)) {
        thread.jobs = oldJobs;
        thread.rows = oldRows;
        this.channel?.send({ kind: "withdraw", id });
      }
    }
    this.notify();
  }
}
