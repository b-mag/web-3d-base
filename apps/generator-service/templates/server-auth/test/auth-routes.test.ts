import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { emptyScene } from '@app/core';
import { AuthError, type AuthUser } from '@app/auth/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { actionFor, isPublic, setupAuth } from '../src/auth';
import { JsonFileSceneStore } from '../src/json-file-store';

/** Fake verifier: the token is just the role name ("none" = valid user without a role). */
const verify = async (token: string): Promise<AuthUser> => {
  if (token === 'bad') throw new AuthError('Invalid or expired sign-in: bad token');
  const role = token === 'none' ? null : (token as AuthUser['role']);
  return { id: `u-${token}`, name: token, role, roles: role ? [role] : [], claims: {} };
};

const publicConfig = { enabled: true as const, provider: 'keycloak', authority: 'http://idp/realms/app', clientId: 'web-app', scope: 'openid profile email', rbac: true };

describe('sign-in check', () => {
  let dir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'auth-'));
    app = await buildApp({ scenes: new JsonFileSceneStore(dir), setup: [setupAuth({ verify, publicConfig })] });
  });
  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  const as = (role: string, method: 'GET' | 'PUT' | 'DELETE', url = '/api/scenes/main') =>
    app.inject({ method, url, headers: { authorization: `Bearer ${role}` }, ...(method === 'PUT' ? { payload: { scene: emptyScene() } } : {}) });

  it('leaves health and the public sign-in config open', async () => {
    expect((await app.inject('/api/health')).statusCode).toBe(200);
    expect((await app.inject('/api/auth/config')).json()).toEqual(publicConfig);
  });

  it('requires a valid token for the API', async () => {
    expect((await app.inject('/api/scenes')).statusCode).toBe(401);
    expect((await as('bad', 'GET')).json().error).toMatch(/Invalid or expired/);
    expect((await as('none', 'GET')).statusCode).toBe(403);
  });

  it('accepts the token from the access_token query parameter (WebSocket connections)', async () => {
    expect((await app.inject('/api/scenes?access_token=viewer')).statusCode).toBe(200);
  });

  it('enforces viewer < operator < admin', async () => {
    expect((await as('viewer', 'GET')).statusCode).toBe(404); // allowed, scene just does not exist
    expect((await as('viewer', 'PUT')).statusCode).toBe(403);
    expect((await as('operator', 'PUT')).statusCode).toBe(200);
    expect((await as('operator', 'DELETE')).statusCode).toBe(403);
    expect((await as('admin', 'DELETE')).statusCode).toBe(204);
  });

  it('reports who is signed in', async () => {
    expect((await as('operator', 'GET', '/api/auth/me')).json()).toMatchObject({ name: 'operator', role: 'operator' });
  });
});

describe('policy helpers', () => {
  it('treats only health, sign-in config, mock feed, the web app and model files as public', () => {
    expect(isPublic('GET', '/')).toBe(true);
    expect(isPublic('GET', '/assets/index.js')).toBe(true);
    expect(isPublic('GET', '/api/health')).toBe(true);
    expect(isPublic('GET', '/api/mock-feed/trucks')).toBe(true);
    expect(isPublic('GET', '/api/assets/0f8fad5b-d9cb-469f-a165-70867728950e/file')).toBe(true);
    expect(isPublic('DELETE', '/api/assets/0f8fad5b-d9cb-469f-a165-70867728950e/file')).toBe(false);
    expect(isPublic('GET', '/api/assets')).toBe(false);
    expect(isPublic('GET', '/api/scenes/main')).toBe(false);
    expect(isPublic('GET', '/api/live?scene=main')).toBe(false);
  });

  it('maps HTTP methods to actions', () => {
    expect(actionFor('GET')).toBe('read');
    expect(actionFor('POST')).toBe('edit');
    expect(actionFor('PUT')).toBe('edit');
    expect(actionFor('DELETE')).toBe('admin');
  });
});
