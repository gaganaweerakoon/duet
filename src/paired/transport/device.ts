import { createStore, get, update } from "idb-keyval";
import type { Device } from "./api";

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
) {
  let next: Saved | undefined;
  await update<Saved | undefined>(
    "current",
    (old) => {
      if (old?.pass !== expected?.pass)
        throw Error("Pairing changed in another tab. Reopen Duet.");
      next = fn(old);
      return next;
    },
    store,
  );
  return next;
}
export async function modify(expected: Local, fn: (current: Local) => void) {
  return (await change(expected, (old) => {
    if (!old || old.phase === "revoking")
      throw Error("This pairing is ending.");
    fn(old);
    return old;
  })) as Local;
}
