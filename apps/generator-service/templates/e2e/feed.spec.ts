import { expect, test } from '@playwright/test';
import { appConfig, openFresh, openPanels } from './helpers';

// External data feed (simulated truck fleet by default); skipped for projects without one.
test.skip(!appConfig.externalFeed, 'This project has no external data feed.');

test('items from the external feed appear in the scene and move', async ({ page }) => {
  await openFresh(page);
  await openPanels(page);
  const list = page.getByRole('listbox', { name: 'Scene entities' });
  await expect(list.getByRole('button', { name: /Truck 01/ })).toBeVisible({ timeout: 20_000 });

  const first = await page.evaluate(() => window.app!.scene.get('feed:truck-01')!.transform.position);
  await expect
    .poll(async () => JSON.stringify(await page.evaluate(() => window.app!.scene.get('feed:truck-01')!.transform.position)), { timeout: 15_000 })
    .not.toBe(JSON.stringify(first));

  // Feed data is shown in the inspector.
  await list.getByRole('button', { name: /Truck 01/ }).click();
  await expect(page.locator('.meta-list')).toContainText('status');
  await expect(page.locator('.meta-list')).toContainText('feed');
});
