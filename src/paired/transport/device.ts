import { createStore, get, promisifyRequest } from "idb-keyval";
import type { Device, Packet } from "./api";

export type Job = { id: string; box: string; at: number; failed?: boolean };
export type Local = Device & {
  phase: "creating" | "joining" | "waiting" | "paired";
  side: number;
  issued: number;
  invite: string;
  deadline: number;
  key: CryptoKey;
  ticket: string;
  verification: string;
  self: string;
  other: string;
  jobs: Job[];
  cursor?: number;
};
export type Revoking = Device & { phase: "revoking" };
export type Saved = Local | Revoking;
const store = createStore("duet-relay-v3", "session");
export const load = () => get<Saved>("current", store);
// Every mutation checks the current credential under an IndexedDB write lock.
// A delayed response from a different tab cannot resurrect a revoked pair.
export async function change(
  expected: Device | undefined,
  fn: (old: Saved | undefined) => Saved | undefined,
  receipt?: Packet,
) {
  return store("readwrite", async (db) => {
    const old: Saved | undefined = await promisifyRequest(db.get("current"));
    if (old?.pass !== expected?.pass)
      throw Error("Pairing changed in another tab. Reopen Duet.");
    const next = fn(old);
    try {
      if (!old || !next || next.phase === "revoking") db.clear();
      if (next) db.put(next, "current");
      if (receipt && next?.phase === "paired") db.put(receipt, receipt.seq);
      await promisifyRequest(db.transaction);
      return next;
    } catch (e) {
      try {
        db.transaction.abort();
      } catch {}
      throw e;
    }
  });
}
export async function modify(expected: Local, fn: (current: Local) => void) {
  return (await change(expected, (old) => {
    if (!old || old.phase === "revoking")
      throw Error("This pairing is ending.");
    fn(old);
    return old;
  })) as Local;
}

// Remove the outbox copy only when we can save the acknowledged ciphertext.
// This is not a sync page. An unseen peer update may precede this sequence.
export async function acknowledge(
  s: Local,
  job: Job,
  ack: Pick<Packet, "seq" | "at">,
) {
  await change(
    s,
    (old) => {
      if (old?.phase !== "paired") throw Error("This pairing is ending.");
      old.jobs = old.jobs.filter((j) => j.id !== job.id);
      return old;
    },
    {
      id: job.id,
      box: job.box,
      side: s.side,
      ttl: 0,
      seq: ack.seq,
      at: ack.at,
    },
  );
}

// Advance the cursor in the same transaction as the ciphertext. A restart
// never skips uncached durable rows. Live signals have no local history.
export function cache(s: Local, packets: Packet[]) {
  return store("readwrite", async (db) => {
    const current: Saved | undefined = await promisifyRequest(
      db.get("current"),
    );
    if (current?.phase !== "paired" || current.pass !== s.pass) return;
    const cursor = packets.at(-1)!.seq;
    if (cursor <= (current.cursor ?? 0)) return;
    try {
      for (const row of packets) if (!row.ttl) db.put(row, row.seq);
      db.put({ ...current, cursor }, "current");
      await promisifyRequest(db.transaction);
    } catch (e) {
      try {
        db.transaction.abort();
      } catch {}
      throw e;
    }
  });
}
export async function cached(s: Local, now: number) {
  // Include acknowledged rows beyond the contiguous sync cursor.
  return store("readwrite", async (db) => {
    const current: Saved | undefined = await promisifyRequest(
      db.get("current"),
    );
    if (current?.phase !== "paired" || current.pass !== s.pass) return [];
    const rows: Packet[] = await promisifyRequest(
      db.getAll(IDBKeyRange.bound(1, Number.MAX_SAFE_INTEGER)),
    );
    return rows.filter((row) => {
      if (row.at + 90 * 86400000 > now) return true;
      db.delete(row.seq);
      return false;
    });
  });
}
