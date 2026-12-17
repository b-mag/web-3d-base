import path from 'node:path';
import { expect, test } from '@playwright/test';
import { apiFetch, appConfig, openFresh, openPanels, signIn, waitForModel } from './helpers';

// These tests need apps/server; they are skipped automatically for frontend-only projects.
test.skip(!appConfig.storage.startsWith('server'), 'This project has no backend server.');

const SAMPLE = path.resolve(import.meta.dirname, '..', 'apps', 'web', 'public', 'models', 'sample-truck.glb');

test('the API reports healthy, with the configured storage', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.ok()).toBe(true);
  expect((await res.json()).storage).toBe(appConfig.storage === 'server-database' ? 'database' : 'json-file');
});

test('changes are saved on the server and load in a fresh browser', async ({ page, browser }) => {
  await openFresh(page);
  await openPanels(page);
  await page.getByRole('listbox', { name: 'Scene entities' }).getByRole('button', { name: /Sample/ }).click();
  await page.getByLabel('Name').fill('Saved on server');
  await page.getByLabel('Name').press('Enter');
  await expect(page.getByTestId('save-status')).toContainText('Saved');

  // With multi-user sync the server saves a moment after the change, so poll.
  await expect
    .poll(async () => JSON.parse((await apiFetch(page, 'GET', `/api/scenes/${appConfig.sceneId}`)).body).scene?.entities.sample?.name, { timeout: 10_000 })
    .toBe('Saved on server');

  // A new browser context has empty browser storage, so the scene can only come from the server.
  const other = await browser.newContext();
  const page2 = await other.newPage();
  await page2.goto('/');
  await signIn(page2, 'operator');
  await openPanels(page2);
  await expect(page2.getByRole('listbox', { name: 'Scene entities' }).getByRole('button', { name: /Saved on server/ })).toBeVisible();
  await other.close();
});

test.describe('model uploads', () => {
  test.skip(!appConfig.assetUploads, 'This project does not accept model uploads.');

  test('an uploaded .glb is compressed, stored, served and rendered', async ({ page, request }) => {
    await openFresh(page);
    await openPanels(page);
    await page.getByTestId('upload-input').setInputFiles(SAMPLE);
    await expect(page.getByText(/Uploaded sample-truck\.glb: .* -> .*% smaller\)/)).toBeVisible({ timeout: 30_000 });

    const id = await page.evaluate(() => window.app!.selection.get());
    const entity = await page.evaluate((eid) => window.app!.scene.get(eid!), id);
    expect(entity?.asset).toMatch(/^\/api\/assets\/[0-9a-f-]+\/file$/);
    await waitForModel(page, id!);

    const file = await request.get(entity!.asset!);
    expect(file.headers()['content-type']).toBe('model/gltf-binary');
    const listed = JSON.parse((await apiFetch(page, 'GET', '/api/assets')).body).assets[0];
    expect(listed.size).toBeLessThan(listed.originalSize);
    expect(listed.compression).toBe(appConfig.meshCompression);
  });

  test('a file that is not a .glb model is rejected with a clear message', async ({ page }) => {
    await openFresh(page);
    await openPanels(page);
    await page.getByTestId('upload-input').setInputFiles({ name: 'notes.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('this text file is not really a 3D model at all') });
    await expect(page.getByText(/\[assets\] .*glTF header/)).toBeVisible();
  });
});
