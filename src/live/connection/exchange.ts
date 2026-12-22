export const inviteFormat = /^Duet2\.[\w-]{32}$/;
const secret = /^[\w-]{43}$/;
const unavailable =
  "Quick pairing is unavailable. Check your connection or use manual pairing.";
const expired =
  "This invite expired, was canceled or has already been used. Create a new one.";
class PairingError extends Error {}
class NetworkError extends PairingError {}

export function explain(error: unknown) {
  return error instanceof PairingError ? error.message : unavailable;
}

async function post(
  action: "create" | "join" | "answer" | "poll" | "cancel",
  body: Record<string, string>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 8000);
  try {
    const response = await fetch("/api/pair/" + action, {
      method: "POST",
      mode: "same-origin",
      redirect: "error",
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      keepalive: action === "cancel",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.status === 410) throw new PairingError(expired);
    if (response.status === 409)
      throw new PairingError(
        "This invite is already claimed. Ask for a new one.",
      );
    if (response.status === 429)
      throw new PairingError(
        "Too many pairing requests. Wait a minute or use manual pairing.",
      );
    if (response.status === 403)
      throw new PairingError(
        "Pairing denied. Use the same trusted Duet address on both devices.",
      );
    if (response.status === 400 || response.status === 413)
      throw new PairingError(
        "Invalid connection details. Start again with a new invite.",
      );
    if (
      !response.ok ||
      !response.headers.get("content-type")?.startsWith("application/json")
    )
      throw new PairingError(unavailable);
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new PairingError(unavailable);
    return data;
  } catch (error) {
    if (error instanceof PairingError) throw error;
    throw new NetworkError(
      "Pairing service unreachable. Check Wi-Fi or use manual pairing.",
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

function code(value: unknown, pattern: RegExp) {
  if (typeof value !== "string" || value.length > 33000 || !pattern.test(value))
    throw new PairingError(unavailable);
  return value;
}

function release(capability: string) {
  // Best effort on navigation or lost connectivity. Rooms also expire server-side.
  void post("cancel", { capability }).catch(() => {});
}

function pause(signal: AbortSignal, ms: number) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(id);
      reject(signal.reason);
    };
    const id = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

// All credentials live only for this attempt. A create/join that was already
// sent may allocate a room even after Cancel. Let its bounded response arrive
// so we can revoke that late capability without touching the next attempt.
export class Exchange {
  private controller = new AbortController();
  private capability = "";
  private expires = 0;
  get signal() {
    return this.controller.signal;
  }
  get seconds() {
    return Math.max(0, Math.ceil((this.expires - Date.now()) / 1000));
  }

  close() {
    if (this.signal.aborted) return;
    this.controller.abort();
    if (this.capability) release(this.capability);
    this.capability = "";
  }

  private reserve(value: unknown, remaining: unknown) {
    const key = code(value, secret);
    if (this.signal.aborted) {
      release(key);
      this.signal.throwIfAborted();
    }
    this.capability = key;
    this.setExpiry(remaining);
  }
  private setExpiry(remaining: unknown) {
    if (
      typeof remaining !== "number" ||
      !Number.isInteger(remaining) ||
      remaining > 300000
    )
      throw new PairingError(unavailable);
    if (remaining <= 0) throw new PairingError(expired);
    const deadline = Date.now() + remaining;
    this.expires = Math.min(this.expires || deadline, deadline);
  }

  async create(offer: string) {
    const data = await post("create", { offer });
    this.reserve(data.creator, data.remaining);
    return code(data.invite, inviteFormat);
  }

  async join(invite: string) {
    const data = await post("join", { invite });
    this.reserve(data.joiner, data.remaining);
    return code(data.offer, /^Duet1\.offer\./);
  }

  async answer(answer: string) {
    const data = await post(
      "answer",
      { joiner: this.capability, answer },
      this.signal,
    );
    if (data.accepted !== true) throw new PairingError(unavailable);
  }

  async wait(update: (status: string) => void) {
    let failures = 0;
    for (;;) {
      await pause(this.signal, failures ? 2000 * failures : 1300);
      if (!this.seconds) throw new PairingError(expired);
      let data;
      try {
        data = await post("poll", { creator: this.capability }, this.signal);
      } catch (error) {
        if (
          this.signal.aborted ||
          !(error instanceof NetworkError) ||
          ++failures > 2
        )
          throw error;
        update("Connection interrupted. Retrying…");
        continue;
      }
      this.signal.throwIfAborted();
      failures = 0;
      if (data.answer !== undefined) {
        const answer = code(data.answer, /^Duet1\.answer\./);
        this.capability = ""; // consumed, no further signaling needed
        return answer;
      }
      this.setExpiry(data.remaining);
      if (data.pending !== "join" && data.pending !== "answer")
        throw new PairingError(unavailable);
      update(
        data.pending === "answer"
          ? "Invite claimed. Waiting for the other device…"
          : "Waiting for someone to join…",
      );
    }
  }
}
