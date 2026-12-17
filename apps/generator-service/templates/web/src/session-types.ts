/** The signed-in user as the UI sees them. */
export interface SessionUser {
  id: string;
  name: string;
  role: 'viewer' | 'operator' | 'admin' | null;
}

/**
 * Sign-in state for the whole app. Without sign-in (src/session.ts for that stack) the user is null,
 * nothing is required, and fetch is the browser's fetch.
 */
export interface Session {
  /** True when this app requires sign-in. */
  required: boolean;
  user: SessionUser | null;
  provider?: string;
  signIn?: () => Promise<void>;
  signOut?: () => Promise<void>;
  getToken: () => Promise<string | undefined>;
  /** fetch() that sends the sign-in token, if any. */
  fetch: typeof fetch;
}
