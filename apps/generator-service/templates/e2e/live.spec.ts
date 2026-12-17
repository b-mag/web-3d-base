import { expect, test } from '@playwright/test';
import { appConfig, openFresh, openPanels, signIn } from './helpers';

// Multi-user sync; skipped automatically for projects without it.
test.skip(!appConfig.realtime, 'This project has no multi-user sync.');

test('two users see each other and each other’s changes live', async ({ browser }) => {
  test.setTimeout(180_000); // two browsers rendering 3D at once
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const a = await contextA.newPage();
  const b = await contextB.newPage();
  try {
    await openFresh(a, 'operator');
    await b.goto('/');
    await signIn(b, 'admin');
    await openPanels(a);
    await openPanels(b);

    await expect(a.getByTestId('presence')).toContainText('2 online');
    await expect(b.getByTestId('presence')).toContainText('2 online');
    await expect(a.getByTestId('live-status')).toContainText('Live');

    // A adds something through the API; B's scene list shows it.
    await a.evaluate(() => window.app!.scene.add({ id: 'live-1', name: 'Made by A', position: [-6, 0, 4] }));
    const listB = b.getByRole('listbox', { name: 'Scene entities' });
    await expect(listB.getByRole('button', { name: /Made by A/ })).toBeVisible();

    // B renames it in the inspector; A sees the new name.
    await listB.getByRole('button', { name: /Made by A/ }).click();
    await b.getByLabel('Name').fill('Renamed by B');
    await b.getByLabel('Name').press('Enter');
    await expect(a.getByRole('listbox', { name: 'Scene entities' }).getByRole('button', { name: /Renamed by B/ })).toBeVisible();

    // Both end up with exactly the same user-made content (feed items keep moving, so they are left out).
    const userMade = () =>
      JSON.stringify(
        window
          .app!.scene.list()
          .filter((e) => e.meta.source !== 'feed')
          .sort((x, y) => x.id.localeCompare(y.id)),
      );
    await expect.poll(async () => (await a.evaluate(userMade)) === (await b.evaluate(userMade)), { timeout: 30_000 }).toBe(true);

    // When B leaves, A sees one person online.
    await contextB.close();
    await expect(a.getByTestId('presence')).toContainText('1 online');
  } finally {
    await contextA.close();
    await contextB.close().catch(() => {});
  }
});
