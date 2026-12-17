import type { SceneCommand, SceneDocument } from '@app/core';

/** A connected user, as everyone else sees them. */
export interface Presence {
  id: string;
  name: string;
  color: string;
  role: string;
  canEdit: boolean;
  /** Entity this user has selected, so others can see it highlighted. */
  selection: string | null;
}

/** Browser -> server. `cid` is the client's id for a command, echoed back on success or rejection. */
export type ClientMessage =
  | { t: 'command'; cid: string; command: SceneCommand }
  | { t: 'select'; id: string | null }
  | { t: 'resync' };

/** Server -> browser. */
export type ServerMessage =
  | { t: 'welcome'; you: Presence; scene: SceneDocument | null; revision: number; users: Presence[] }
  | { t: 'applied'; command: SceneCommand; revision: number; by: string; cid?: string }
  | { t: 'rejected'; cid: string; error: string }
  | { t: 'snapshot'; scene: SceneDocument | null; revision: number }
  | { t: 'presence'; users: Presence[] }
  | { t: 'error'; error: string };

export function encode(message: ClientMessage | ServerMessage): string {
  return JSON.stringify(message);
}

/** Parses an incoming client message; returns null for anything malformed. */
export function decodeClientMessage(raw: string): ClientMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  const msg = m as Record<string, unknown>;
  if (msg.t === 'command' && typeof msg.cid === 'string' && typeof msg.command === 'object' && msg.command !== null) return msg as ClientMessage;
  if (msg.t === 'select' && (typeof msg.id === 'string' || msg.id === null)) return msg as ClientMessage;
  if (msg.t === 'resync') return msg as ClientMessage;
  return null;
}

const COLORS = ['#e4572e', '#17bebb', '#ffc914', '#76b041', '#9b5de5', '#f15bb5', '#00bbf9', '#fb8500'];

/** Stable colour per user id. */
export function colorFor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length]!;
}
