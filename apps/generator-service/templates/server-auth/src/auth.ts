import { AuthError, can, type Action, type AuthUser, type TokenVerifier } from '@app/auth/server';
import type { FastifyInstance, FastifyRequest } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user (set by the sign-in check). */
    user?: AuthUser;
  }
}

export interface AuthSetupOptions {
  verify: TokenVerifier;
  /** Sent to the browser by GET /api/auth/config. */
  publicConfig: { enabled: true; provider: string; authority: string; clientId: string; scope: string; rbac: boolean; rolesClaim?: string };
}

/** Paths anyone may call without signing in. */
export function isPublic(method: string, url: string): boolean {
  const path = url.split('?')[0] ?? '';
  if (!path.startsWith('/api/')) return true; // the web app itself
  if (path === '/api/health' || path === '/api/auth/config') return true;
  if (path.startsWith('/api/mock-feed/')) return true;
  // Uploaded model files: their ids are unguessable, and 3D loaders cannot send tokens.
  if (method === 'GET' && /^\/api\/assets\/[0-9a-f-]{36}\/file$/.test(path)) return true;
  return false;
}

/** read for GET, admin for DELETE, edit for everything else. */
export function actionFor(method: string): Action {
  if (method === 'GET' || method === 'HEAD') return 'read';
  if (method === 'DELETE') return 'admin';
  return 'edit';
}

function tokenFrom(req: FastifyRequest): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  // Browsers cannot set headers on WebSocket connections, so /api/live passes the token in the URL.
  const query = req.query as { access_token?: string } | undefined;
  return query?.access_token;
}

/**
 * Checks the sign-in token on every API request and enforces roles:
 * viewer = read, operator = read + edit, admin = everything (including deletes).
 */
export function setupAuth(options: AuthSetupOptions) {
  return (app: FastifyInstance) => {
    app.addHook('onRequest', async (req, reply) => {
      if (isPublic(req.method, req.url)) return;
      const token = tokenFrom(req);
      if (!token) return reply.code(401).send({ error: 'Sign in required.' });
      try {
        req.user = await options.verify(token);
      } catch (err) {
        if (err instanceof AuthError) return reply.code(err.status).send({ error: err.message });
        throw err;
      }
      if (!req.user.role) return reply.code(403).send({ error: 'Your account has no role for this application (viewer, operator or admin).' });
      const action = actionFor(req.method);
      if (!can(req.user.role, action)) return reply.code(403).send({ error: `Your role (${req.user.role}) cannot ${action === 'admin' ? 'delete' : 'change'} things here.` });
    });

    app.get('/api/auth/config', async () => options.publicConfig);
    app.get('/api/auth/me', async (req) => ({ id: req.user!.id, name: req.user!.name, role: req.user!.role, roles: req.user!.roles }));
  };
}
