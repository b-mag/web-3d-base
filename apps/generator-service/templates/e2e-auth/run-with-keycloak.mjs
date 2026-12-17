// Runs the end-to-end tests against the real Keycloak from infra/keycloak instead of the test provider.
// Start Keycloak first: scripts\win\start-keycloak.bat (or npm run keycloak:start).
import { spawnSync } from 'node:child_process';

const res = await fetch('http://localhost:8080/realms/app/.well-known/openid-configuration').catch(() => null);
if (!res?.ok) {
  console.error('Keycloak is not reachable at http://localhost:8080 — start it with scripts\\win\\start-keycloak.bat and wait about a minute.');
  process.exit(1);
}
const result = spawnSync('npx playwright test', { stdio: 'inherit', shell: true, env: { ...process.env, KEYCLOAK_E2E: '1' } });
process.exit(result.status ?? 1);
