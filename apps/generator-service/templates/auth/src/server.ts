import { createRemoteJWKSet, customFetch, jwtVerify, type JWTPayload } from 'jose';
import { displayName, effectiveRole, extractRoles, type Role } from './roles';

export * from './roles';

export interface VerifierOptions {
  /** OIDC issuer, e.g. http://localhost:8080/realms/app (Keycloak). */
  issuer: string;
  /** The web app's client id. Tokens must be issued to it (azp) or for it (aud). */
  clientId: string;
  /** Set when your provider issues tokens for a separate API audience (Entra ID, Auth0). */
  audience?: string;
  /** Extra claim to read roles from (see extractRoles). */
  rolesClaim?: string;
  /** Role-based authorization on/off. */
  rbac: boolean;
  fetchImpl?: typeof fetch;
}

export interface AuthUser {
  id: string;
  name: string;
  role: Role | null;
  roles: string[];
  claims: JWTPayload;
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status: 401 | 403 = 401,
  ) {
    super(message);
  }
}

/**
 * Verifies access tokens: signature against the provider's published keys (JWKS, discovered from
 * /.well-known/openid-configuration and cached), issuer, expiry and audience/authorized party.
 */
export function createTokenVerifier(options: VerifierOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
  let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  async function keys() {
    if (jwks) return jwks;
    const res = await fetchImpl(`${options.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`);
    if (!res.ok) throw new AuthError(`Could not reach the identity provider at ${options.issuer} (${res.status}).`);
    const discovery = (await res.json()) as { jwks_uri?: string };
    if (!discovery.jwks_uri) throw new AuthError('The identity provider did not publish jwks_uri.');
    jwks = createRemoteJWKSet(new URL(discovery.jwks_uri), { [customFetch]: fetchImpl });
    return jwks;
  }

  return async function verify(token: string): Promise<AuthUser> {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, await keys(), {
        issuer: options.issuer,
        ...(options.audience ? { audience: options.audience } : {}),
      }));
    } catch (err) {
      if (err instanceof AuthError) throw err;
      throw new AuthError(`Invalid or expired sign-in: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!options.audience) {
      const aud = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
      if (payload.azp !== options.clientId && !aud.includes(options.clientId)) {
        throw new AuthError('The sign-in token was issued to a different application.');
      }
    }
    const roles = extractRoles(payload as Record<string, unknown>, { clientId: options.clientId, rolesClaim: options.rolesClaim });
    return {
      id: payload.sub ?? 'unknown',
      name: displayName(payload as Record<string, unknown>),
      role: effectiveRole(roles, options.rbac),
      roles,
      claims: payload,
    };
  };
}

export type TokenVerifier = ReturnType<typeof createTokenVerifier>;
