import { startBrowserSession, type PublicAuthConfig } from '@app/auth/browser';
import type { Session } from './session-types';

/**
 * Sign-in through the identity provider configured on the server (GET /api/auth/config),
 * using the Authorization Code flow with PKCE.
 */
export async function startSession(): Promise<Session> {
  const res = await fetch('/api/auth/config');
  if (!res.ok) throw new Error(`Could not load the sign-in settings from the server (${res.status}). Is it running?`);
  const config = (await res.json()) as PublicAuthConfig;
  const browser = await startBrowserSession(config);
  return {
    required: true,
    user: browser.user,
    provider: browser.provider,
    signIn: browser.signIn,
    signOut: browser.signOut,
    getToken: browser.getToken,
    fetch: browser.fetch,
  };
}
