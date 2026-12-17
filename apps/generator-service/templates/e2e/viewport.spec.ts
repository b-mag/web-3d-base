import { expect, test } from '@playwright/test';
import { appConfig, entityScreenPoint, openFresh, openPanels, userItems, waitForModel } from './helpers';

// These tests need the 3D engine; they are skipped automatically for 2D projects.
test.skip(!appConfig.is3d, 'This project has no 3D viewport.');

test.beforeEach(async ({ page }) => {
  await openFresh(page);
  await openPanels(page);
});

test('serves the sample model and the Draco decoder without a CDN', async ({ request }) => {
  const model = await request.get(appConfig.sampleModel);
  expect(model.ok()).toBe(true);
  expect((await model.body()).subarray(0, 4).toString()).toBe('glTF');
  const wasm = await request.get('/decoders/draco/draco_decoder.wasm');
  expect(wasm.ok()).toBe(true);
});

test('loads the .glb with shadows and renders a non-empty frame', async ({ page }) => {
  await waitForModel(page);
  const shadows = await page.evaluate(() => {
    let casters = 0;
    window.__engine!.scene.getObjectByName('entity:sample')!.traverse((o) => {
      if ((o as { castShadow?: boolean }).castShadow) casters++;
    });
    return { casters, enabled: window.__engine!.gl.shadowMap.enabled };
  });
  expect(shadows.enabled).toBe(true);
  expect(shadows.casters).toBeGreaterThan(5);

  // The canvas should contain many distinct colours (sky, ground, model, shading).
  const colours = await page.evaluate(() => {
    const src = window.__engine!.gl.domElement;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0, 64, 64);
    const data = ctx.getImageData(0, 0, 64, 64).data;
    const set = new Set<number>();
    for (let i = 0; i < data.length; i += 4) set.add((data[i]! >> 3) * 1024 + (data[i + 1]! >> 3) * 32 + (data[i + 2]! >> 3));
    return set.size;
  });
  expect(colours).toBeGreaterThan(40);
});

test('the FPS overlay is on by default, reports a frame rate and its toggle persists', async ({ page }) => {
  const overlay = page.getByTestId('fps-overlay');
  await expect(overlay).toBeVisible();
  await expect(page.getByTestId('fps-value')).toHaveText(/^\d+$/, { timeout: 10_000 });
  await page.getByRole('button', { name: 'FPS' }).click();
  await expect(overlay).toBeHidden();
  await expect(page.getByTestId('save-status')).toContainText('Saved');
  await page.reload();
  await expect(page.getByRole('button', { name: 'FPS' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('fps-overlay')).toBeHidden();
});

test('clicking the model in the viewport selects it; clicking empty ground deselects', async ({ page }) => {
  await waitForModel(page);
  const canvas = page.locator('[data-testid="viewport"] canvas');
  const point = await entityScreenPoint(page, 'sample');
  await canvas.click({ position: point });
  await expect(page.getByLabel('Name')).toHaveValue('Sample truck');
  expect(await page.evaluate(() => window.app!.selection.get())).toBe('sample');

  const box = await canvas.boundingBox();
  await canvas.click({ position: { x: 20, y: box!.height - 20 } });
  await expect(page.getByText('Select something in the scene to edit it.')).toBeVisible();
});

test('inspector changes move the 3D object', async ({ page }) => {
  await waitForModel(page);
  await page.evaluate(() => window.app!.selection.set('sample'));
  await page.getByLabel('Position Z').fill('-4');
  await page.getByLabel('Rotation Y').fill('90');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const g = window.__engine!.scene.getObjectByName('entity:sample')!;
        return [Math.round(g.position.z * 100) / 100, Math.round(g.rotation.y * 100) / 100];
      }),
    )
    .toEqual([-4, 1.57]);
});

test('gizmo modes switch and the camera can be reset', async ({ page }) => {
  await page.getByRole('radio', { name: 'Rotate' }).click();
  await expect(page.getByRole('radio', { name: 'Rotate' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Reset view' }).click();
  const camera = await page.evaluate(() => window.__engine!.camera.position.toArray().map((n) => Math.round(n)));
  expect(camera).toEqual([11, 8, 13]);
});

test('many models stay interactive (simple load check)', async ({ page }) => {
  await page.evaluate(() => {
    for (let i = 0; i < 24; i++) window.app!.scene.add({ name: `Load ${i}`, asset: '/models/sample-truck.glb', position: [(i % 6) * 5 - 12, 0, Math.floor(i / 6) * 8 - 20] });
  });
  await expect(userItems(page)).toHaveCount(25);
  await expect(page.getByTestId('fps-value')).toHaveText(/^\d+$/, { timeout: 10_000 });
});
