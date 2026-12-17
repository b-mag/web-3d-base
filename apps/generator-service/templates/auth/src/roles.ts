/** Application roles, lowest to highest. Each role can do everything the roles below it can. */
export const ROLES = ['viewer', 'operator', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** What a request wants to do. */
export type Action = 'read' | 'edit' | 'admin';

const REQUIRED: Record<Action, Role> = { read: 'viewer', edit: 'operator', admin: 'admin' };

export function can(role: Role | null, action: Action): boolean {
  if (!role) return false;
  return ROLES.indexOf(role) >= ROLES.indexOf(REQUIRED[action]);
}

/**
 * The role a user gets from the role names in their token.
 * With role-based authorization off, every signed-in user can do everything (admin).
 * With it on, the highest known role wins; a user with none of the roles gets no access (null).
 */
export function effectiveRole(tokenRoles: readonly string[], rbac: boolean): Role | null {
  if (!rbac) return 'admin';
  const lower = new Set(tokenRoles.map((r) => r.toLowerCase()));
  for (const role of [...ROLES].reverse()) if (lower.has(role)) return role;
  return null;
}

/**
 * Collects role names from the places providers put them:
 * - Keycloak: realm_access.roles and resource_access[clientId].roles
 * - Microsoft Entra ID and many others: roles
 * - Auth0 and custom setups: a configurable claim, e.g. "https://example.com/roles" or "app.roles"
 */
export function extractRoles(claims: Record<string, unknown>, options: { clientId?: string; rolesClaim?: string } = {}): string[] {
  const roles = new Set<string>();
  const add = (v: unknown) => {
    if (Array.isArray(v)) for (const r of v) if (typeof r === 'string') roles.add(r);
  };
  add((claims.realm_access as { roles?: unknown } | undefined)?.roles);
  if (options.clientId) add(((claims.resource_access as Record<string, { roles?: unknown }> | undefined)?.[options.clientId])?.roles);
  add(claims.roles);
  if (options.rolesClaim) {
    if (options.rolesClaim in claims) add(claims[options.rolesClaim]);
    else add(options.rolesClaim.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], claims));
  }
  return [...roles];
}

/** Display name from standard OIDC claims. */
export function displayName(claims: Record<string, unknown>): string {
  for (const key of ['name', 'preferred_username', 'email', 'sub']) {
    const v = claims[key];
    if (typeof v === 'string' && v) return v;
  }
  return 'User';
}
