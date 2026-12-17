import { useState } from 'react';
import { appConfig } from '../app.config';
import type { Session } from '../session-types';

const PROVIDER_NAMES: Record<string, string> = { keycloak: 'Keycloak', entra: 'Microsoft', auth0: 'Auth0', 'generic-oidc': 'your organization' };

/** Shown when this app requires sign-in and nobody is signed in. */
export function SignIn({ session }: { session: Session }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const provider = PROVIDER_NAMES[session.provider ?? ''] ?? 'your organization';
  return (
    <main className="sign-in">
      <div className="sign-in-card">
        <h1>{appConfig.title}</h1>
        <p>Sign in with {provider} to continue.</p>
        <button
          type="button"
          className="tool is-on sign-in-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await session.signIn?.();
            } catch (err) {
              setError(`Could not reach the sign-in service: ${err instanceof Error ? err.message : String(err)}`);
              setBusy(false);
            }
          }}
        >
          {busy ? 'Redirecting…' : `Sign in with ${provider}`}
        </button>
        {error && <p className="status-error">{error}</p>}
      </div>
    </main>
  );
}
