import { createStore, keys, del, get, update } from "idb-keyval";
import { useEffect, useRef, useState } from "react";
import { id, messageText, object, type Pair } from "./model";

type Job = {
  token: string;
  due: number;
  text: string;
  reply?: string;
  lease?: number;
  failed?: boolean;
};
const changes = new EventTarget();
const mounted = new Set<string>();
let db: ReturnType<typeof createStore> | undefined;
const store = () => (db ??= createStore("duet-chat-queue-v3", "scheduled"));
const jobs = (v: unknown): Job[] =>
  Array.isArray(v)
    ? v
        .filter(
          (j): j is Job =>
            object(j) &&
            id(j.token) &&
            messageText(j.text) &&
            Number.isSafeInteger(j.due) &&
            (!j.reply || id(j.reply)),
        )
        .slice(0, 32)
    : [];
async function change(key: string, fn: (all: Job[]) => Job[]) {
  await update<unknown>(key, (value) => fn(jobs(value)), store());
  changes.dispatchEvent(new Event("change"));
}
export async function schedule(
  pair: Pair,
  text: string,
  due: number,
  reply?: string,
) {
  if (!messageText(text) || !Number.isFinite(due) || due <= pair.now())
    throw Error("Choose a future time and enter a message.");
  const key = pair.pairId;
  if (!key || pair.unpairPending) throw Error("Pairing unavailable.");
  const token = crypto.randomUUID();
  let full = false;
  await change(key, (items) => {
    full = items.length >= 32;
    return full
      ? items
      : [...items, { token, due, text, reply }].sort((a, b) => a.due - b.due);
  });
  if (full) throw Error("There are already 32 scheduled messages.");
}
export function reschedule(key: string, token: string, retry = false) {
  return change(key, (items) =>
    items.flatMap((j) =>
      j.token !== token || j.lease
        ? [j]
        : retry
          ? [{ ...j, failed: false, due: 0 }]
          : [],
    ),
  );
}
export function useJobs(key: string) {
  const [items, set] = useState<Job[]>([]);
  const [error, fail] = useState(false);
  useEffect(() => {
    let epoch = 0;
    const read = () => {
      const ticket = ++epoch;
      void get(key, store())
        .then((value) => {
          if (ticket === epoch) {
            set(jobs(value));
            fail(false);
          }
        })
        .catch(() => {
          if (ticket === epoch) fail(true);
        });
    };
    read();
    changes.addEventListener("change", read);
    window.addEventListener("focus", read);
    return () => {
      epoch++;
      changes.removeEventListener("change", read);
      window.removeEventListener("focus", read);
    };
  }, [key]);
  return { items, error };
}
// A short transactional lease keeps two tabs from dispatching the same job.
// The original job token also survives a crash after enqueue but before cleanup.
export function useDispatcher(pair: Pair) {
  const latest = useRef(pair);
  latest.current = pair;
  const key = pair.pairId;
  const { items } = useJobs(key);
  const lock = useRef(false);
  useEffect(() => {
    if (!key) return;
    void keys(store())
      .then((all) =>
        Promise.all(all.filter((k) => k !== key).map((k) => del(k, store()))),
      )
      .catch(() => {});
    if (pair.unpairPending) {
      void del(key, store()).catch(() => {});
      return;
    }
    // Shell keeps Calls mounted across routes and drops it on revocation.
    // Page reload itself does not unmount React. Ignore strict-mode remounts.
    mounted.add(key);
    return () => {
      mounted.delete(key);
      queueMicrotask(() => {
        if (!mounted.has(key)) void del(key, store()).catch(() => {});
      });
    };
  }, [key, pair.unpairPending]);
  useEffect(() => {
    if (!key || !items.length || pair.unpairPending) return;
    let live = true;
    async function check() {
      const p = latest.current;
      if (
        !live ||
        lock.current ||
        p.pairId !== key ||
        !p.connected ||
        p.unpairPending
      )
        return;
      const now = p.now();
      const job = items.find(
        (j) => j.due <= now && !j.failed && (!j.lease || j.lease < now),
      );
      if (!job) return;
      const token = job.token;
      lock.current = true;
      let acquired = false;
      try {
        await change(key, (all) =>
          all.map((j) => {
            if (
              j.token !== token ||
              j.failed ||
              j.due > now ||
              (j.lease && j.lease >= now)
            )
              return j;
            acquired = true;
            return { ...j, lease: now + 30000 };
          }),
        );
        if (!acquired || !mounted.has(key)) return;
        const current = latest.current;
        if (
          current.pairId !== key ||
          current.unpairPending ||
          !current.connected
        )
          return;
        if (
          !current.events.some(
            (e) =>
              e.own &&
              e.kind === "message" &&
              object(e.data) &&
              e.data.token === token,
          )
        ) {
          await current.send("message", {
            text: job.text,
            token,
            ...(job.reply ? { reply: job.reply } : {}),
          });
        }
        await change(key, (all) => all.filter((j) => j.token !== token));
      } catch {
        if (acquired)
          await change(key, (all) =>
            all.map((j) =>
              j.token === token ? { ...j, lease: undefined, failed: true } : j,
            ),
          ).catch(() => {});
      } finally {
        lock.current = false;
      }
    }
    const interval = setInterval(check, 1200);
    window.addEventListener("focus", check);
    void check();
    return () => {
      live = false;
      clearInterval(interval);
      window.removeEventListener("focus", check);
    };
  }, [items, key, pair.connected, pair.unpairPending]);
}
