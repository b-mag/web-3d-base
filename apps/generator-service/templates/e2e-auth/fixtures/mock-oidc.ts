/**
 * A tiny OpenID Connect provider for end-to-end tests ONLY. It implements just enough of the standard
 * (discovery, Authorization Code + PKCE, token, refresh, JWKS, userinfo, logout) for the real sign-in
 * code to run unchanged — the same flow it uses with Keycloak. Never use it outside tests.
 *
 *   npx tsx e2e/fixtures/mock-oidc.ts        (listens on MOCK_OIDC_PORT, default 4499)
 *
 * The login page offers three users whose roles match the Keycloak realm: viewer, operator, admin.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const PORT = Number(process.env.MOCK_OIDC_PORT ?? 4499);
const ISSUER = `http://127.0.0.1:${PORT}`;

const USERS: Record<string, { name: string; roles: string[] }> = {
  viewer: { name: 'Vera Viewer', roles: ['viewer'] },
  operator: { name: 'Olga Operator', roles: ['operator'] },
  admin: { name: 'Ada Admin', roles: ['admin'] },
};

const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'mock-1', alg: 'RS256', use: 'sig' };

interface Grant {
  user: string;
  clientId: string;
  redirectUri: string;
  challenge: string;
  nonce?: string;
}
const codes = new Map<string, Grant>();
const refreshTokens = new Map<string, Grant>();

async function issueTokens(g: Grant) {
  const u = USERS[g.user]!;
  const common = { name: u.name, preferred_username: g.user, email: `${g.user}@example.com` };
  const sign = (claims: Record<string, unknown>, aud: string) =>
    new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).setIssuer(ISSUER).setSubject(`mock-${g.user}`).setAudience(aud).setIssuedAt().setExpirationTime('1h').sign(privateKey);
  const refresh = randomBytes(24).toString('base64url');
  refreshTokens.set(refresh, g);
  return {
    token_type: 'Bearer',
    expires_in: 3600,
    access_token: await sign({ ...common, azp: g.clientId, realm_access: { roles: u.roles }, scope: 'openid profile email' }, 'account'),
    id_token: await sign({ ...common, azp: g.clientId, ...(g.nonce ? { nonce: g.nonce } : {}) }, g.clientId),
    refresh_token: refresh,
    scope: 'openid profile email',
  };
}

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  let body = '';
  for await (const chunk of req) body += chunk;
  return new URLSearchParams(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', ISSUER);
  if (req.method === 'OPTIONS') return send(res, 204, '');

  switch (url.pathname) {
    case '/.well-known/openid-configuration':
      return send(res, 200, {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
        userinfo_endpoint: `${ISSUER}/userinfo`,
        end_session_endpoint: `${ISSUER}/logout`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        scopes_supported: ['openid', 'profile', 'email'],
      });

    case '/jwks':
      return send(res, 200, { keys: [jwk] });

    case '/authorize': {
      // Login page: one button per test user.
      const buttons = Object.entries(USERS)
        .map(([id, u]) => {
          const approve = new URL(`${ISSUER}/approve`);
          url.searchParams.forEach((v, k) => approve.searchParams.set(k, v));
          approve.searchParams.set('user', id);
          return `<p><a role="button" href="${approve.href}">Sign in as ${u.name} (${u.roles.join(', ')})</a></p>`;
        })
        .join('');
      return send(res, 200, `<!doctype html><title>Test sign-in</title><h1>Test sign-in</h1>${buttons}`, 'text/html');
    }

    case '/approve': {
      const p = url.searchParams;
      const user = p.get('user') ?? '';
      if (!USERS[user] || p.get('code_challenge_method') !== 'S256' || !p.get('code_challenge') || !p.get('redirect_uri')) {
        return send(res, 400, { error: 'invalid_request' });
      }
      const code = randomBytes(16).toString('base64url');
      codes.set(code, { user, clientId: p.get('client_id') ?? '', redirectUri: p.get('redirect_uri')!, challenge: p.get('code_challenge')!, nonce: p.get('nonce') ?? undefined });
      const back = new URL(p.get('redirect_uri')!);
      back.searchParams.set('code', code);
      if (p.get('state')) back.searchParams.set('state', p.get('state')!);
      res.writeHead(302, { Location: back.href });
      return res.end();
    }

    case '/token': {
      const form = await readForm(req);
      if (form.get('grant_type') === 'refresh_token') {
        const g = refreshTokens.get(form.get('refresh_token') ?? '');
        return g ? send(res, 200, await issueTokens(g)) : send(res, 400, { error: 'invalid_grant' });
      }
      const g = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const verifier = form.get('code_verifier') ?? '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (!g || g.challenge !== challenge || g.redirectUri !== form.get('redirect_uri')) return send(res, 400, { error: 'invalid_grant' });
      return send(res, 200, await issueTokens(g));
    }

    case '/userinfo': {
      // Echo the standard claims from the (already signed) access token.
      const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      try {
        const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as Record<string, unknown>;
        return send(res, 200, { sub: claims.sub, name: claims.name, preferred_username: claims.preferred_username, email: claims.email });
      } catch {
        return send(res, 401, { error: 'invalid_token' });
      }
    }

    case '/logout': {
      res.writeHead(302, { Location: url.searchParams.get('post_logout_redirect_uri') ?? '/' });
      return res.end();
    }

    case '/health':
      return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'not_found' });
});

server.listen(PORT, '127.0.0.1', () => console.log(`Mock OIDC provider (tests only) on ${ISSUER}`));
