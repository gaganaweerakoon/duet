export class Refusal extends Error {
  constructor(public status: number) {
    super(
      (
        {
          400: "Check the supplied data.",
          401: "This device is no longer paired.",
          403: "Access denied.",
          404: "This file is unavailable or has expired.",
          409: "The request conflicts with an existing record.",
          410: "Invitation expired, canceled or already used.",
          413: "The upload is too large.",
          415: "This file type is not supported.",
          429: "Too many requests. Please wait a minute.",
          507: "Pair storage limit reached.",
        } as Record<number, string>
      )[status] || "Cannot reach Duet. Check your connection.",
    );
  }
}
export type Device = { pairId: string; pass: string };
export type Packet = {
  id: string;
  side: number;
  seq: number;
  at: number;
  box: string;
  ttl: number;
};
type Sync = {
  side: number;
  peerName: string | null;
  deadline: number;
  online: boolean;
  rows: (Omit<Packet, "box"> & { body: string })[];
  more: boolean;
};
type Results = {
  create: { deadline: number };
  join: { deadline: number };
  sync: Sync;
  send: { seq: number; at: number };
  unpair: { revoked: boolean };
  ice: { servers: RTCIceServer[] };
  begin: { parts: number };
  put: { stored: boolean };
  finish: { complete: boolean };
  meta: { bytes: number; mime: string; expires: number };
  get: { box: string };
  remove: { removed: boolean };
};
export type Requester = <K extends keyof Results>(
  op: K,
  data?: Record<string, unknown>,
  signal?: AbortSignal,
) => Promise<Results[K]>;
export function requester(
  device: Device,
  life: AbortSignal,
  adjust: (time: number) => void,
): Requester {
  return async (op, data = {}, signal) => {
    const abort = new AbortController();
    const stop = () => abort.abort();

    const before = Date.now();
    signal?.throwIfAborted();
    life.throwIfAborted();
    const timeout = window.setTimeout(stop, 20000);
    life.addEventListener("abort", stop);
    signal?.addEventListener("abort", stop);
    try {
      const res = await fetch("/api/v3/" + op, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        credentials: "same-origin",
        signal: abort.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Duet-Device": device.pass,
        },
        body: JSON.stringify({ ...data, pairId: device.pairId }),
      });
      const result = await res.json();
      if (!Number.isSafeInteger(result?.now)) throw new Refusal(503);
      if (Date.now() - before < 5000)
        adjust(Math.round(result.now - (before + Date.now()) / 2));
      if (!res.ok) throw new Refusal(res.status);
      life.throwIfAborted();
      signal?.throwIfAborted();
      return result;
    } catch (e) {
      signal?.throwIfAborted();
      life.throwIfAborted();
      throw e instanceof Refusal ? e : new Refusal(503);
    } finally {
      clearTimeout(timeout);
      life.removeEventListener("abort", stop);
      signal?.removeEventListener("abort", stop);
    }
  };
}
