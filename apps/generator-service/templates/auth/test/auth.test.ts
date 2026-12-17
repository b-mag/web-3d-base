import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { decodeJwt } from '../src/browser';
import { can, displayName, effectiveRole, extractRoles } from '../src/roles';
import { AuthError, createTokenVerifier } from '../src/server';

describe('roles', () => {
  it('orders permissions viewer < operator < admin', () => {
    expect(can('viewer', 'read')).toBe(true);
    expect(can('viewer', 'edit')).toBe(false);
    expect(can('operator', 'edit')).toBe(true);
    expect(can('operator', 'admin')).toBe(false);
    expect(can('admin', 'admin')).toBe(true);
    expect(can(null, 'read')).toBe(false);
  });

  it('picks the highest known role, ignores unknown ones, and gives admin when RBAC is off', () => {
    expect(effectiveRole(['offline_access', 'viewer', 'Operator'], true)).toBe('operator');
    expect(effectiveRole(['uma_authorization'], true)).toBeNull();
    expect(effectiveRole([], false)).toBe('admin');
  });

  it('reads roles from Keycloak, Entra ID and custom claims', () => {
    expect(extractRoles({ realm_access: { roles: ['viewer'] } })).toEqual(['viewer']);
    expect(extractRoles({ resource_access: { 'web-app': { roles: ['admin'] }, other: { roles: ['x'] } } }, { clientId: 'web-app' })).toEqual(['admin']);
    expect(extractRoles({ roles: ['operator'] })).toEqual(['operator']);
    expect(extractRoles({ 'https://example.com/roles': ['admin'] }, { rolesClaim: 'https://example.com/roles' })).toEqual(['admin']);
    expect(extractRoles({ app: { roles: ['viewer'] } }, { rolesClaim: 'app.roles' })).toEqual(['viewer']);
  });

  it('builds a display name from standard claims', () => {
    expect(displayName({ name: 'Olga Operator', preferred_username: 'operator' })).toBe('Olga Operator');
    expect(displayName({ preferred_username: 'operator' })).toBe('operator');
    expect(displayName({})).toBe('User');
  });
});

describe('createTokenVerifier', () => {
  const ISSUER = 'http://idp.test/realms/app';

  async function provider() {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    const fetchImpl = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith('/.well-known/openid-configuration')) return Response.json({ issuer: ISSUER, jwks_uri: `${ISSUER}/certs` });
      if (u.endsWith('/certs')) return Response.json({ keys: [jwk] });
      return new Response('nf', { status: 404 });
    }) as typeof fetch;
    const sign = (claims: Record<string, unknown>, opts: { issuer?: string; exp?: string } = {}) =>
      new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(opts.issuer ?? ISSUER).setSubject('u1').setIssuedAt().setExpirationTime(opts.exp ?? '5m').sign(privateKey);
    return { fetchImpl, sign };
  }

  it('accepts a valid Keycloak-style token and maps its role', async () => {
    const { fetchImpl, sign } = await provider();
    const verify = createTokenVerifier({ issuer: ISSUER, clientId: 'web-app', rbac: true, fetchImpl });
    const user = await verify(await sign({ azp: 'web-app', name: 'Olga', realm_access: { roles: ['operator'] } }));
    expect(user).toMatchObject({ id: 'u1', name: 'Olga', role: 'operator' });
  });

  it('rejects tokens for another client, from another issuer, expired or tampered with', async () => {
    const { fetchImpl, sign } = await provider();
    const verify = createTokenVerifier({ issuer: ISSUER, clientId: 'web-app', rbac: true, fetchImpl });
    await expect(verify(await sign({ azp: 'other-app' }))).rejects.toThrow(/different application/);
    await expect(verify(await sign({ azp: 'web-app' }, { issuer: 'http://evil.test' }))).rejects.toBeInstanceOf(AuthError);
    await expect(verify(await sign({ azp: 'web-app' }, { exp: '-1m' }))).rejects.toThrow(/Invalid or expired/);
    const token = await sign({ azp: 'web-app', realm_access: { roles: ['viewer'] } });
    const [h, , s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ azp: 'web-app', sub: 'u1', iss: ISSUER, realm_access: { roles: ['admin'] }, exp: 9999999999 })).toString('base64url');
    await expect(verify(`${h}.${forged}.${s}`)).rejects.toBeInstanceOf(AuthError);
  });

  it('checks an explicit API audience when configured', async () => {
    const { fetchImpl, sign } = await provider();
    const verify = createTokenVerifier({ issuer: ISSUER, clientId: 'spa', audience: 'api://app', rbac: true, fetchImpl });
    await expect(verify(await sign({ aud: 'api://app', roles: ['viewer'] }))).resolves.toMatchObject({ role: 'viewer' });
    await expect(verify(await sign({ aud: 'api://other' }))).rejects.toBeInstanceOf(AuthError);
  });

  it('reports an unreachable provider clearly', async () => {
    const verify = createTokenVerifier({ issuer: ISSUER, clientId: 'web-app', rbac: true, fetchImpl: (async () => new Response('', { status: 503 })) as typeof fetch });
    await expect(verify('a.b.c')).rejects.toThrow(/Could not reach the identity provider/);
  });
});

describe('decodeJwt', () => {
  it('reads the payload of a token and tolerates garbage', () => {
    const payload = Buffer.from(JSON.stringify({ name: 'Zoë' })).toString('base64url');
    expect(decodeJwt(`x.${payload}.y`)).toEqual({ name: 'Zoë' });
    expect(decodeJwt('garbage')).toEqual({});
    expect(decodeJwt(undefined)).toEqual({});
  });
});
