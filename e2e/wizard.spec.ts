import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_OUTPUT } from './paths';

/** Answers questions by visible option label, pressing Next for anything not listed (keeps the default). */
async function answerQuestions(page: Page, choices: Record<string, string> = {}) {
  for (let i = 0; i < 20; i++) {
    const heading = page.locator('h1');
    const title = (await heading.textContent()) ?? '';
    if (!/\?$/.test(title.trim())) break; // left the questions step
    const entry = Object.entries(choices).find(([q]) => title.includes(q));
    if (entry) await page.getByLabel(entry[1]).check();
    const next = page.getByRole('button', { name: /^(Next|Choose layout)$/ });
    await next.click();
  }
  await expect(page.getByRole('heading', { name: 'Pick the screen layout' })).toBeVisible();
}

async function generate(page: Page, name: string) {
  await expect(page.getByLabel('Output folder')).toHaveValue(E2E_OUTPUT);
  await page.getByLabel('Project name').fill(name);
  await expect(page.getByTestId('target-status')).toContainText('Will create');
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Project generated' })).toBeVisible();
}

test('default answers generate a 3D single-user project with the sanity scenario', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'How central is 3D to this application?' })).toBeVisible();
  await answerQuestions(page);

  await page.getByRole('radio', { name: /Sidebar \+ viewport \+ inspector/ }).click();
  await page.getByRole('button', { name: 'Review stack' }).click();

  await expect(page.getByLabel('3D engine')).toHaveValue('r3f');
  await expect(page.getByLabel('Backend server')).toHaveValue('none');
  await page.getByRole('button', { name: 'Continue to generate' }).click();

  await generate(page, 'default-viewer');

  const root = path.join(E2E_OUTPUT, 'default-viewer');
  const spec = JSON.parse(await readFile(path.join(root, 'project.spec.json'), 'utf8'));
  expect(spec.layout).toBe('sidebar-inspector');
  expect(spec.selection.renderer3d).toBe('r3f');
  expect(spec.selection.sanityScenario).toBe('rts-silicon');
  expect(existsSync(path.join(root, 'scenarios', 'rts-silicon', 'README.md'))).toBe(true);
  expect(existsSync(path.join(root, 'apps', 'server'))).toBe(false);
});

test('truck-tracking answers produce a multi-user stack with SSO, roles, feed and database', async ({ page }) => {
  await page.goto('/');
  await answerQuestions(page, {
    'How central is 3D': '3D is one panel among forms and dashboards',
    'What does the 3D scene represent': 'A large outdoor area',
    'Who uses the application': 'Many users sharing the same live data',
    'read data from another system': 'Yes — poll an HTTP/REST API',
    'Who should be able to sign in': 'Organization single sign-on (OIDC)',
    'different permissions': 'Yes — viewer / operator / admin roles',
  });

  // Recommended layout for a live feed is the bottom-panel layout.
  await expect(page.getByRole('radio', { name: /Top bar \+ viewport/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Review stack' }).click();

  for (const [label, value] of [
    ['Camera navigation', 'map'],
    ['Backend server', 'node-fastify'],
    ['Real-time sync', 'websocket'],
    ['Database', 'sqlite-drizzle'],
    ['Identity provider', 'keycloak'],
    ['Authorization', 'rbac'],
    ['External data feed', 'rest-poll'],
  ] as const) {
    await expect(page.getByLabel(label, { exact: true })).toHaveValue(value);
  }

  await page.getByRole('button', { name: 'Continue to generate' }).click();
  await generate(page, 'truck-tracker');

  const root = path.join(E2E_OUTPUT, 'truck-tracker');
  for (const file of ['apps/server/src/app.ts', 'packages/db/src/schema.ts', 'packages/realtime/src/hub.ts', 'packages/auth/src/server.ts', 'packages/feeds/src/adapters.ts', 'infra/keycloak/realm-app.json']) {
    expect(existsSync(path.join(root, file)), file).toBe(true);
  }
});

test('a 2D answer path drops the 3D engine and the sanity scenario', async ({ page }) => {
  await page.goto('/');
  await answerQuestions(page, { 'How central is 3D': 'No 3D needed' });
  await page.getByRole('button', { name: 'Review stack' }).click();
  await expect(page.getByLabel('3D engine')).toHaveValue('none');
  await expect(page.getByLabel('Sanity-check scenario')).toHaveValue('none');
});

test('overriding a component that needs a backend shows a conflict that one click fixes', async ({ page }) => {
  await page.goto('/');
  await answerQuestions(page);
  await page.getByRole('button', { name: 'Review stack' }).click();

  await page.getByLabel('Real-time sync').selectOption('websocket');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('needs Backend server');
  await expect(page.getByRole('button', { name: 'Continue to generate' })).toBeDisabled();

  await alert.getByRole('button', { name: /Change Backend server to Node.js/ }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByLabel('Backend server')).toHaveValue('node-fastify');
  await expect(page.getByRole('button', { name: 'Continue to generate' })).toBeEnabled();
});

test('KTX2 is listed but cannot be selected', async ({ page }) => {
  await page.goto('/');
  await answerQuestions(page);
  await page.getByRole('button', { name: 'Review stack' }).click();
  await expect(page.getByLabel('Texture compression').locator('option[value="ktx2"]')).toBeDisabled();
});

test('refuses to generate into a folder that already has files', async ({ page }) => {
  const taken = path.join(E2E_OUTPUT, 'already-here');
  await mkdir(taken, { recursive: true });
  await writeFile(path.join(taken, 'keep.txt'), 'do not touch');

  await page.goto('/');
  await answerQuestions(page);
  await page.getByRole('button', { name: 'Review stack' }).click();
  await page.getByRole('button', { name: 'Continue to generate' }).click();
  await page.getByLabel('Project name').fill('already-here');
  await expect(page.getByTestId('target-status')).toContainText('already exists');
  await expect(page.getByRole('button', { name: 'Generate', exact: true })).toBeDisabled();
  expect(await readFile(path.join(taken, 'keep.txt'), 'utf8')).toBe('do not touch');
});

test('the folder picker browses into a sub-folder', async ({ page }) => {
  await mkdir(path.join(E2E_OUTPUT, 'client-work'), { recursive: true });
  await page.goto('/');
  await answerQuestions(page);
  await page.getByRole('button', { name: 'Review stack' }).click();
  await page.getByRole('button', { name: 'Continue to generate' }).click();
  await expect(page.getByLabel('Output folder')).toHaveValue(E2E_OUTPUT);

  await page.getByRole('button', { name: 'Browse', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose output folder' });
  await dialog.getByRole('button', { name: 'client-work' }).click();
  await dialog.getByRole('button', { name: 'Use this folder' }).click();
  await expect(page.getByLabel('Output folder')).toHaveValue(path.join(E2E_OUTPUT, 'client-work'));
});
