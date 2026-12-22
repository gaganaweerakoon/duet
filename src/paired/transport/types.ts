// A reference is an opaque capability *within* an authenticated pair.
export type FileRef = string;
export const MAX_FILE_BYTES = 16 * 1024 * 1024;
export const MAX_EVENT_BYTES = 64 * 1024;
export type Item = {
  id: string;
  own: boolean;
  at: number;
  kind: string;
  data: unknown;
  pending?: boolean;
  failed?: boolean;
  seq?: number;
  expires?: number;
};
export type Pair = {
  status: "loading" | "new" | "waiting" | "paired";
  pairId: string;
  name: string;
  partner: string;
  invite: string;
  busy: boolean;
  error: string;
  online: boolean;
  connected: boolean;
  events: Item[];
  inviteExpires?: number;
  verification?: string;
  unpairPending?: boolean;
  create(name: string): Promise<void>;
  join(name: string, code: string): Promise<void>;
  unpair(): Promise<void>;
  send(kind: string, data: unknown): Promise<string>;
  retry(id: string): Promise<void>;
  now(): number;
  upload(blob: Blob, signal?: AbortSignal): Promise<FileRef>;
  download(ref: FileRef, signal?: AbortSignal): Promise<Blob>;
  removeFile(ref: FileRef): Promise<void>;
};
