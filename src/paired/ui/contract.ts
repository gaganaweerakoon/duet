import type { ComponentType } from "react";

// UI's structural view of the public contract. Keep this branch buildable
// independently of the other workspaces. No transport implementation here.
export type EventItem = {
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
export type Session = {
  status: "loading" | "new" | "waiting" | "paired";
  pairId: string;
  name: string;
  partner: string;
  invite: string;
  busy: boolean;
  error: string;
  online: boolean;
  connected: boolean;
  events: EventItem[];
  inviteExpires?: number;
  verification?: string;
  unpairPending?: boolean;
  create(name: string): Promise<void>;
  join(name: string, code: string): Promise<void>;
  unpair(): Promise<void>;
  send(kind: string, data: unknown): Promise<string>;
  retry(id: string): Promise<void>;
  now(): number;
};

type WithPair = { pair: Session };
export type Features = {
  Chat?: ComponentType<WithPair & { active: boolean }>;
  Calls?: ComponentType<WithPair>;
  preview?: (events: EventItem[]) => unknown;
  Music?: ComponentType<
    WithPair & { open: boolean; onOpenChange: (open: boolean) => void }
  >;
  Together?: ComponentType<WithPair & { onListen: () => void }>;
  Mood?: ComponentType<WithPair & { own: boolean }>;
  Gestures?: ComponentType<WithPair & { active: boolean }>;
};
