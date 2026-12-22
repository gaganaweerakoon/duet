import { Refusal, requester, type Packet, type Requester } from "./api";
import {
  credentials,
  encode,
  identity,
  lifetime,
  seal,
  unpack,
} from "./crypto";
import {
  cache,
  cached,
  change,
  load,
  modify,
  type Local,
  type Saved,
} from "./device";
import { upload, download } from "./files";
import type { Item, Pair } from "./types";

const describe = (e: unknown) =>
  e instanceof Refusal
    ? e.message
    : "Device storage unavailable. Check space and reopen Duet.";
const uuid = () => crypto.randomUUID();
const blank = {
  status: "new" as const,
  pairId: "",
  name: "",
  partner: "",
  invite: "",
  verification: "",
  inviteExpires: 0,
  online: false,
  connected: false,
  busy: false,
  error: "",
  unpairPending: false,
  events: [] as Item[],
};

export class Controller {
  private listeners = new Set<() => void>();
  private session?: Saved;
  private name = "";
  private other = "";
  private life = new AbortController();
  private active = false;
  private running = false;
  private again = false;
  private timer = 0;
  private expiry = 0;
  private offset = 0;
  private after = 0;
  private backoff = 0;
  private idle = 0;
  private items = new Map<string, Item>();
  private inboxError = false;
  private cacheError = false;
  private channel?: BroadcastChannel;
  private api!: Requester;
  private version = 0;
  private readonly now = () => Date.now() + this.offset;

  private view: Pair;
  constructor() {
    this.view = {
      ...blank,
      status: "loading",
      create: (name) => this.begin(name),
      join: (name, code) => this.begin(name, code),
      unpair: this.unpair,
      send: this.send,
      retry: this.retry,
      now: this.now,
      upload: (blob, signal) =>
        upload(this.api, this.paired().key, blob, signal),
      download: (file, signal) =>
        download(this.api, this.paired().key, file, signal),
      iceServers: async () => {
        this.paired();
        return (await this.api("ice")).servers;
      },
      removeFile: async (file) => {
        this.paired();
        await this.api("remove", { file });
      },
    };
  }
  snapshot = () => this.view;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private patch(values: Partial<Pair>) {
    if (!this.active) return;
    if (
      !Object.entries(values).some(([k, v]) => this.view[k as keyof Pair] !== v)
    )
      return;
    this.view = { ...this.view, ...values };
    for (const f of this.listeners) f();
  }
  private present(s: Local) {
    this.patch({
      status: s.phase === "paired" ? "paired" : "waiting",
      pairId: s.pairId,
      name: this.name,
      partner: this.other,
      invite: s.phase === "waiting" && !s.side ? s.invite : "",
      inviteExpires: s.deadline,
      verification: s.verification,
    });
  }
  private updateList() {
    clearTimeout(this.expiry);
    let soon = Infinity;
    for (const [id, item] of this.items) {
      if ((item.expires ?? item.at + 90 * 86400000) <= this.now() && item.seq)
        this.items.delete(id);
      else if (item.expires) soon = Math.min(item.expires, soon);
    }
    if (soon < Infinity)
      this.expiry = window.setTimeout(
        () => this.updateList(),
        Math.max(1, soon - this.now()),
      );
    this.patch({
      events: [...this.items.values()].sort(
        (a, b) =>
          (a.seq ?? Infinity) - (b.seq ?? Infinity) ||
          a.at - b.at ||
          a.id.localeCompare(b.id),
      ),
    });
  }
  private reset() {
    this.version++;
    this.life.abort();
    this.life = new AbortController();
    clearTimeout(this.timer);
    clearTimeout(this.expiry);
    this.items.clear();
    this.after = this.idle = this.backoff = 0;
    this.name = this.other = "";
    this.inboxError = false;
    this.cacheError = false;
    this.session = undefined;
    this.api = async () => {
      throw Error("Pair first.");
    };
  }
  private attach(s: Saved) {
    this.session = s;
    this.api = requester(
      { pairId: s.pairId, pass: s.pass },
      this.life.signal,
      (offset) => {
        this.offset = offset;
      },
    );
  }
  start = () => {
    this.active = true;
    const events = new AbortController();
    for (const event of ["online", "offline", "focus", "pageshow"])
      window.addEventListener(event, this.wake, { signal: events.signal });
    document.addEventListener("visibilitychange", this.wake, {
      signal: events.signal,
    });
    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel("duet-pair-change");
      this.channel.onmessage = () => {
        void this.restore();
      };
    }
    void this.restore();
    return () => {
      this.active = false;
      events.abort();
      this.channel?.close();
      this.reset();
    };
  };
  private async restore() {
    this.reset();
    const current = this.version;
    this.patch({ ...blank, status: "loading" });
    try {
      const s = await load();
      if (current !== this.version) return;
      if (!s) {
        this.patch(blank);
        return;
      }
      this.attach(s);
      if (s.phase === "revoking") {
        this.pending();
        this.wake();
        return;
      }
      const name = identity(await unpack(s.key, "name:" + s.side, s.self));
      const other = s.other
        ? identity(await unpack(s.key, "name:" + (1 - s.side), s.other))
        : "";
      const jobs = await Promise.all(
        s.jobs.map(async (job) => ({
          ...(await unpack(
            s.key,
            "event:" + s.side + ":" + job.id + ":0",
            job.box,
          )),
          id: job.id,
          at: job.at,
          own: true,
          pending: !job.failed,
          failed: job.failed,
        })),
      );
      if (current !== this.version) return;
      this.name = name;
      this.other = other;
      for (const job of jobs) this.items.set(job.id, job);
      const rows = await cached(s, this.now());
      for (let i = 0; i < rows.length; i += 80) {
        const events = await Promise.all(
          rows.slice(i, i + 80).map((row) => this.incoming(s, row)),
        );
        if (current !== this.version) return;
        for (const e of events) if (e) this.items.set(e.id, e);
      }
      if (current !== this.version) return;
      this.after = s.cursor ?? 0;
      this.present(s);
      this.updateList();
      this.wake();
    } catch (e) {
      if (current === this.version)
        this.patch({ ...blank, error: describe(e) });
    }
  }
  private async begin(value: string, code?: string) {
    if (this.view.busy || this.view.status !== "new") return;
    this.patch({ busy: true, error: "" });
    const current = this.version;
    try {
      const name = identity(value),
        side = Number(code !== undefined);
      const info = await credentials(code);
      const self = await seal(info.key, "name:" + side, encode(name));
      const s: Local = {
        ...info,
        side,
        self,
        other: "",
        issued: this.now(),
        phase: side ? "joining" : "creating",
        jobs: [],
        deadline: 0,
      };
      if (current !== this.version) return;
      await change(undefined, () => s);
      if (current !== this.version) return;
      this.name = name;
      this.attach(s);
      this.present(s);
      this.channel?.postMessage("changed");
      await this.cycle();
    } catch (e) {
      if (current === this.version)
        this.patch({
          error:
            e instanceof Error && !(e instanceof DOMException)
              ? e.message
              : describe(e),
        });
    } finally {
      if (current === this.version) this.patch({ busy: false });
    }
  }
  private pending() {
    this.patch({
      ...blank,
      status: "waiting",
      unpairPending: true,
      error: "Unpair pending. Connect to revoke both devices.",
    });
  }
  private unpair = async () => {
    const s = this.session;
    if (!s || s.phase === "revoking") {
      this.wake();
      return;
    }
    const pending = {
      phase: "revoking" as const,
      pairId: s.pairId,
      pass: s.pass,
    };
    this.reset();
    this.pending();
    const current = this.version;
    try {
      await change(s, () => pending);
      this.channel?.postMessage("changed");
    } catch {
      // Never fall back to flushing the old queue after the user revoked.
      if (current === this.version)
        this.patch({
          error:
            "Could not save the request. Keep this page open while reconnecting.",
        });
    }
    if (current !== this.version) return;
    this.attach(pending);
    await this.cycle();
  };
  private async erase(s: Saved, reason: string) {
    await change(s, () => undefined);
    if (s.pass !== this.session?.pass) return;
    this.reset();
    this.patch({ ...blank, error: reason });
    this.channel?.postMessage("changed");
  }
  private paired() {
    const s = this.session;
    if (!s || s.phase !== "paired") throw Error("Pair first.");
    return s;
  }
  private send = async (kind: string, data: unknown) => {
    const s = this.paired();
    const ttl = lifetime(kind),
      id = uuid(),
      at = this.now(),
      version = this.version;
    const encoded = encode({ kind, data });
    // Local rendering must use exactly the JSON that the partner receives.
    data = JSON.parse(new TextDecoder().decode(encoded)).data;
    const box = await seal(
      s.key,
      "event:" + s.side + ":" + id + ":" + ttl,
      encoded,
    );
    if (version !== this.version) throw Error("Pairing changed.");
    if (ttl) {
      if (!navigator.onLine || !this.view.connected)
        throw Error("Connect to send a live update.");
      const ack = await this.api("send", { event: id, ttl, box });
      if (version !== this.version) throw Error("Pairing changed.");
      this.items.set(id, {
        id,
        kind,
        data,
        own: true,
        ...ack,
        expires: ack.at + ttl * 1000,
      });
    } else {
      await modify(s, (local) => {
        if (local.jobs.length >= 128)
          throw Error("Outbox full. Reconnect or retry pending items.");
        local.jobs.push({ id, at, box });
      });
      if (version !== this.version) throw Error("Pairing changed.");
      this.items.set(id, { id, kind, data, own: true, at, pending: true });
    }
    this.updateList();
    this.wake();
    return id;
  };
  private retry = async (id: string) => {
    const s = this.paired();
    await modify(s, (local) => {
      const job = local.jobs.find((j) => j.id === id);
      if (job) job.failed = false;
    });
    const item = this.items.get(id);
    if (item?.failed)
      this.items.set(id, { ...item, pending: true, failed: false });
    this.updateList();
    this.wake();
  };
  private wake = () => {
    clearTimeout(this.timer);
    this.idle = 0;
    if (!this.session || !this.active) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.timer = window.setTimeout(() => void this.cycle(), 0);
  };
  private async incoming(s: Local, row: Packet) {
    const expires = row.ttl ? row.at + row.ttl * 1000 : undefined;
    if (expires && expires <= this.now()) return;
    try {
      const { kind, data } = await unpack(
        s.key,
        "event:" + row.side + ":" + row.id + ":" + row.ttl,
        row.box,
      );
      if (typeof kind !== "string" || lifetime(kind) !== row.ttl) throw Error();
      return {
        id: row.id,
        kind,
        data,
        own: s.side === row.side,
        seq: row.seq,
        at: row.at,
        expires,
      };
    } catch {
      this.inboxError = true;
    }
  }
  private async flush(s: Local, api: Requester, signal: AbortSignal) {
    // Always sync/revalidate before attempting any queued write on a new cycle.
    const local = await load();
    if (local?.phase !== "paired" || local.pass !== s.pass) {
      void this.restore();
      return;
    }
    for (const job of local.jobs.filter((j) => !j.failed).slice(0, 20)) {
      signal.throwIfAborted();

      const existing = this.items.get(job.id);
      try {
        const ack = existing?.seq
          ? { seq: existing.seq, at: existing.at }
          : await api("send", { event: job.id, ttl: 0, box: job.box });
        signal.throwIfAborted();
        await modify(s, (x) => {
          x.jobs = x.jobs.filter((j) => j.id !== job.id);
        });
        signal.throwIfAborted();
        if (existing)
          this.items.set(job.id, {
            ...existing,
            ...ack,
            pending: false,
            failed: false,
          });
        this.updateList();
        this.idle = 0;
      } catch (e) {
        if (
          !(e instanceof Refusal) ||
          ![400, 409, 413, 415, 507].includes(e.status)
        )
          throw e;
        await modify(s, (x) => {
          const j = x.jobs.find((j) => j.id === job.id);
          if (j) j.failed = true;
        });
        signal.throwIfAborted();
        if (existing)
          this.items.set(job.id, { ...existing, pending: false, failed: true });
        this.updateList();
      }
    }
    if (local.jobs.filter((j) => !j.failed).length > 20) this.again = true;
  }
  private async cycle() {
    if (this.running) {
      this.again = true;
      return;
    }
    let s = this.session;
    if (!s || !this.active) return;
    this.running = true;
    this.again = false;
    const signal = this.life.signal,
      api = this.api;
    let delay = 1000;
    try {
      if (!navigator.onLine) throw new Refusal(503);
      if (s.phase === "revoking") {
        await api("unpair");
        await this.erase(s, "");
        return;
      }
      if (s.phase === "creating" || s.phase === "joining") {
        const joining = s.phase === "joining";
        const result = await api(joining ? "join" : "create", {
          ticket: s.ticket,
          name: s.self,
          issued: s.issued,
        });
        signal.throwIfAborted();
        const updated = await modify(s, (x) => {
          if (x.phase !== "paired") {
            x.phase = "waiting";
            x.deadline = result.deadline;
            x.ticket = "";
          }
        });
        signal.throwIfAborted();
        s = this.session = updated;
        this.present(s);
      }
      const sync = await api("sync", { after: this.after });
      signal.throwIfAborted();
      if (sync.peerName && s.phase !== "paired") {
        const other = identity(
          await unpack(s.key, "name:" + (1 - s.side), sync.peerName),
        );
        const updated = await modify(s, (x) => {
          x.phase = "paired";
          x.other = sync.peerName!;
          x.invite = "";
          x.ticket = "";
        });
        signal.throwIfAborted();
        this.other = other;
        s = this.session = updated;
        this.present(s);
      }
      if (sync.rows.length) {
        const local = s;
        const packets = sync.rows.map(({ body, ...row }) => ({
          ...row,
          box: body,
        }));
        const events = await Promise.all(
          packets.map((row) => this.incoming(local, row)),
        );
        signal.throwIfAborted();
        // After a storage failure keep live delivery usable but freeze the
        // persisted cursor. The next launch must fetch the entire gap.
        if (!this.cacheError) {
          try {
            await cache(local, packets);
          } catch {
            this.cacheError = true;
          }
        }
        signal.throwIfAborted();
        for (const e of events) if (e) this.items.set(e.id, e);
        this.after = sync.rows.at(-1)!.seq;
        this.updateList();
        this.idle = 0;
      }
      this.patch({
        online: sync.online,
        connected: true,
        error: this.cacheError
          ? "Could not cache updates. Free space and reopen Duet."
          : this.inboxError
            ? "A damaged update was skipped."
            : "",
      });
      if (s.phase === "paired") await this.flush(s, api, signal);
      this.backoff = 0;
      if (sync.more) this.again = true;
      delay = document.hidden
        ? 12000
        : s.phase === "waiting"
          ? 2000
          : this.idle++ < 12
            ? 1000
            : sync.online
              ? 3000
              : 8000;
    } catch (e) {
      if (signal.aborted) return;
      if (
        e instanceof Refusal &&
        ([401, 410].includes(e.status) ||
          (e.status === 409 && s.phase === "creating"))
      ) {
        const reason =
          s.phase === "revoking"
            ? ""
            : s.phase === "waiting"
              ? "Invitation expired or canceled."
              : e.message;
        try {
          await this.erase(s, reason);
        } catch {
          await this.restore();
        }
        return;
      }
      this.patch({
        connected: false,
        online: false,
        error:
          s.phase === "revoking"
            ? "Unpair pending. Reconnect to finish."
            : describe(e),
      });
      delay =
        e instanceof Refusal && e.status === 429
          ? 60000
          : Math.min(30000, 1000 * 2 ** this.backoff++);
    } finally {
      this.running = false;
      if (this.active && this.session) {
        clearTimeout(this.timer);
        this.timer = window.setTimeout(
          () => void this.cycle(),
          this.again ? 0 : delay,
        );
      }
    }
  }
}
