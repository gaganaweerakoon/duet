import { createStore, get, update } from "idb-keyval";
import { MAX_QUEUE, MAX_ROWS, uid, type Thread } from "./protocol";

const store = createStore("duet-live-v1", "local");
const key = "conversations";
type Snapshot = { revision: string; threads: Thread[] };

// Single writer per revision. A stale tab must not silently undo a clear
// or replace newer history. Coalesce changes while a write is outstanding.
export class History {
  threads: Thread[] = [];
  loading = true;
  saving = false;
  error = "";
  private revision?: string;
  private dirty = false;
  private blocked = false;

  constructor(private notify: () => void) {}
  async load() {
    try {
      const value = await get<Snapshot>(key, store);
      if (value) {
        if (!Array.isArray(value.threads) || !value.revision) throw Error();
        this.threads = value.threads;
        this.revision = value.revision;
      }
    } catch {
      this.blocked = true;
      this.error =
        "Could not read local history. Saving is disabled. Reopen Live chat to retry.";
    } finally {
      this.loading = false;
      this.notify();
    }
  }
  get available() {
    return !this.loading && !this.blocked;
  }
  get jobs() {
    return this.threads.reduce((n, t) => n + t.jobs.length, 0);
  }
  get count() {
    return this.threads.reduce((n, t) => n + t.rows.length, 0);
  }
  async save() {
    if (!this.available) return;
    this.dirty = true;
    if (this.saving) return;
    this.saving = true;
    this.notify();
    try {
      while (this.dirty) {
        this.dirty = false;
        const revision = uid();
        const threads = structuredClone(
          this.threads.filter((t) => t.rows.length || t.jobs.length),
        );
        await update<Snapshot>(
          key,
          (old) => {
            if (old?.revision !== this.revision) {
              this.blocked = true;
              throw Error();
            }
            return { revision, threads };
          },
          store,
        );
        this.revision = revision;
        this.error = "";
      }
    } catch {
      this.error = this.blocked
        ? "History changed in another tab. Reopen Live chat before saving."
        : "Storage failed. Changes may only exist in this tab. Check space and retry saving.";
    } finally {
      this.saving = false;
      this.notify();
    }
  }
  enable(thread: Thread) {
    if (
      !this.available ||
      this.count + thread.rows.length > MAX_ROWS ||
      this.jobs + thread.jobs.length > MAX_QUEUE
    )
      return false;
    this.threads = this.threads.filter((t) => t.rows.length || t.jobs.length);
    this.threads.push(thread);
    void this.save();
    return true;
  }
  clear() {
    this.threads = [];
    void this.save();
  }
}
