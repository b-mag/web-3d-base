import { expect, type Page } from '@playwright/test';
import { appConfig } from '../apps/web/src/app.config';

export { appConfig };

export type Role = 'viewer' | 'operator' | 'admin';

/** The scene every test starts from (matches seedSampleScene in apps/web/src/bootstrap.ts). */
export function freshScene() {
  return {
    version: 1,
    settings: { showFps: true },
    entities: {
      sample: {
        id: 'sample',
        name: appConfig.is3d ? 'Sample truck' : 'Sample item',
        kind: appConfig.is3d ? 'model' : 'item',
        ...(appConfig.is3d ? { asset: appConfig.sampleModel } : {}),
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        meta: { animate: false },
      },
    },
  };
}

const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Main toolbar' });
const signInButton = (page: Page) => page.getByRole('button', { name: /^Sign in with/ });

/**
 * Signs in when the app requires it: through the test OpenID Connect provider, or through the real
 * Keycloak login form when running `npm run test:e2e:keycloak` (username = password = role).
 */
export async function signIn(page: Page, role: Role = 'operator') {
  if (!appConfig.auth) return;
  await expect(toolbar(page).or(signInButton(page))).toBeVisible({ timeout: 20_000 });
  if (!(await signInButton(page).isVisible())) return;
  await signInButton(page).click();
  const keycloakUser = page.locator('#username');
  const testUser = page.getByRole('button', { name: new RegExp(`Sign in as .*\\(${role}\\)`) });
  await expect(keycloakUser.or(testUser)).toBeVisible({ timeout: 20_000 });
  if (await keycloakUser.isVisible()) {
    await keycloakUser.fill(role);
    await page.locator('#password').fill(role);
    await page.locator('#kc-login').click();
  } else {
    await testUser.click();
  }
  await expect(toolbar(page)).toBeVisible({ timeout: 20_000 });
}

/** Calls the API from inside the page, with the signed-in user's token when there is one. */
export async function apiFetch(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(
    async ({ method, path, body }) => {
      let token: string | undefined;
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i)!;
        if (key.startsWith('oidc.user:')) token = (JSON.parse(sessionStorage.getItem(key)!) as { access_token?: string }).access_token;
      }
      const res = await fetch(path, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, body: await res.text() };
    },
    { method, path, body },
  );
}

/**
 * Opens the app signed in as `role`, starting from the sample scene: clears browser storage and,
 * with a backend, saves the fresh scene on the server (live users get it immediately).
 */
export async function openFresh(page: Page, role: Role = 'operator') {
  await page.goto('/');
  await signIn(page, role);
  await expect(toolbar(page)).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  if (appConfig.storage.startsWith('server')) {
    const res = await apiFetch(page, 'PUT', `/api/scenes/${appConfig.sceneId}`, { scene: freshScene() });
    expect(res.status, res.body).toBe(200);
  }
  await page.reload();
  await expect(toolbar(page)).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => Boolean(window.app));
}

/** Scene list items made by people (feed items such as trucks are left out). */
export function userItems(page: Page) {
  return page
    .getByRole('listbox', { name: 'Scene entities' })
    .getByRole('option')
    .filter({ hasNot: page.locator('.kind', { hasText: /^truck$/ }) });
}

/** Waits until the given entity's .glb model has been loaded into the three.js scene. */
export async function waitForModel(page: Page, entityId = 'sample') {
  await page.waitForFunction(
    (id) => {
      const group = window.__engine?.scene.getObjectByName(`entity:${id}`);
      let meshes = 0;
      group?.traverse((o) => {
        if ((o as { isMesh?: boolean }).isMesh) meshes++;
      });
      return meshes > 5;
    },
    entityId,
    { timeout: 30_000 },
  );
}

/** Screen position (CSS pixels, relative to the canvas) of an entity, projected with the live camera. */
export async function entityScreenPoint(page: Page, entityId: string, heightOffset = 1.2) {
  return page.evaluate(
    ({ id, dy }) => {
      const engine = window.__engine!;
      const group = engine.scene.getObjectByName(`entity:${id}`)!;
      const v = group.getWorldPosition(group.position.clone());
      v.y += dy;
      v.project(engine.camera);
      const rect = engine.gl.domElement.getBoundingClientRect();
      return { x: ((v.x + 1) / 2) * rect.width, y: ((1 - v.y) / 2) * rect.height };
    },
    { id: entityId, dy: heightOffset },
  );
}

/** Opens collapsed HUD panels in the immersive layout (no-op in other layouts). */
export async function openPanels(page: Page) {
  for (const name of ['Show panel', 'Show activity']) {
    const btn = page.getByRole('button', { name });
    if (await btn.count()) await btn.click();
  }
}
