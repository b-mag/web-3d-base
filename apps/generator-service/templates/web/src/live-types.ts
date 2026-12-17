/** Someone connected to the same scene (multi-user mode). */
export interface LiveUser {
  id: string;
  name: string;
  color: string;
  role: string;
  canEdit: boolean;
  selection: string | null;
}

/** What the UI needs from the live connection (see src/live.ts; null when the stack has no multi-user sync). */
export interface LiveConnection {
  start(): Promise<boolean>;
  stop(): void;
  getStatus(): 'connecting' | 'live' | 'offline';
  getUsers(): LiveUser[];
  getYou(): LiveUser | null;
  pendingCount(): number;
  subscribe(listener: () => void): () => void;
}
