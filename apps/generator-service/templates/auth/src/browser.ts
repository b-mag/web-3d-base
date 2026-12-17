import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts';
import { displayName, effectiveRole, extractRoles, type Role } from './roles';

export * from './roles';

/** What the server tells the browser about sign-in (GET /api/auth/config). */
export interface PublicAuthConfig {
  enabled: boolean;
  provider: string;
  authority: string;
  clientId: string;
  scope: string;
  rbac: boolean;
  rolesClaim?: string;
}

export interface SessionUser {
  id: string;
  name: string;
  role: Role | null;
}

export interface BrowserSession {
  user: SessionUser | null;
  provider: string;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  getToken(): Promise<string | undefined>;
  /** fetch() that adds `Authorization: Bearer <token>`. */
  fetch: typeof fetch;
}

/**
 * Browser sign-in with the Authorization Code flow + PKCE (no secrets in the browser).
 * Call once at startup: it completes a redirect back from the provider if there is one.
 */
export async function startBrowserSession(config: PublicAuthConfig): Promise<BrowserSession> {
  const origin = window.location.origin;
  const manager = new UserManager({
    authority: config.authority,
    client_id: config.clientId,
    redirect_uri: `${origin}/`,
    post_logout_redirect_uri: `${origin}/`,
    response_type: 'code',
    scope: config.scope,
    automaticSilentRenew: true,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  });

  const params = new URLSearchParams(window.location.search);
  let user: User | null = null;
  if (params.has('code') && params.has('state')) {
    user = await manager.signinRedirectCallback();
    window.history.replaceState({}, document.title, window.location.pathname);
  } else {
    user = await manager.getUser();
    if (user?.expired) user = null;
  }

  const toSessionUser = (u: User | null): SessionUser | null => {
    if (!u) return null;
    // Roles are read from the access token (where providers put them), falling back to the ID token claims.
    const claims = { ...u.profile, ...decodeJwt(u.access_token) } as Record<string, unknown>;
    return {
      id: u.profile.sub,
      name: displayName(claims),
      role: effectiveRole(extractRoles(claims, { clientId: config.clientId, rolesClaim: config.rolesClaim }), config.rbac),
    };
  };

  const session: BrowserSession = {
    user: toSessionUser(user),
    provider: config.provider,
    signIn: () => manager.signinRedirect(),
    signOut: async () => {
      await manager.removeUser();
      try {
        await manager.signoutRedirect();
      } catch {
        window.location.assign('/');
      }
    },
    getToken: async () => (await manager.getUser())?.access_token,
    fetch: async (input, init) => {
      const token = await session.getToken();
      const headers = new Headers(init?.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return fetch(input, { ...init, headers });
    },
  };
  return session;
}

/** Reads a JWT's payload without verifying it (the server verifies; the browser only displays). */
export function decodeJwt(token: string | undefined): Record<string, unknown> {
  if (!token) return {};
  try {
    const part = token.split('.')[1] ?? '';
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decodeURIComponent(escape(json))) as Record<string, unknown>;
  } catch {
    return {};
  }
}
