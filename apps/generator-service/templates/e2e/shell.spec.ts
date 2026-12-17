import { expect, test } from '@playwright/test';
import { appConfig, openFresh, openPanels, userItems } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFresh(page);
  await openPanels(page);
});

test('renders the configured layout with every region', async ({ page }) => {
  await expect(page.locator(`[data-layout="${appConfig.layout}"]`)).toBeVisible();
  await expect(page.locator('[data-region="viewport"]')).toBeVisible();
  await expect(page.getByRole('listbox', { name: 'Scene entities' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Inspector' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
});

test('the application API on window.app changes the scene and the UI follows', async ({ page }) => {
  await page.evaluate(() => window.app!.scene.add({ id: 'api-made', name: 'Made by API', position: [6, 0, 0] }));
  const outliner = page.getByRole('listbox', { name: 'Scene entities' });
  await expect(outliner.getByRole('button', { name: /Made by API/ })).toBeVisible();
  await page.evaluate(() => window.app!.selection.set('api-made'));
  await expect(page.getByLabel('Name')).toHaveValue('Made by API');
});

test('edits made in the inspector are saved and survive a reload', async ({ page }) => {
  await page.getByRole('listbox', { name: 'Scene entities' }).getByRole('button', { name: /Sample/ }).click();
  await page.getByLabel('Position X').fill('3.5');
  await page.getByLabel('Name').fill('Renamed sample');
  await page.getByLabel('Name').press('Enter');
  await expect(page.getByTestId('save-status')).toContainText('Saved');

  await page.reload();
  await openPanels(page);
  await page.getByRole('listbox', { name: 'Scene entities' }).getByRole('button', { name: /Renamed sample/ }).click();
  await expect(page.getByLabel('Position X')).toHaveValue('3.5');
});

test('toolbar add, delete, undo and redo', async ({ page }) => {
  const toolbar = page.getByRole('toolbar', { name: 'Main toolbar' });
  const items = userItems(page);
  await expect(items).toHaveCount(1);
  await toolbar.getByRole('button', { name: /^Add/ }).click();
  await expect(items).toHaveCount(2);
  await toolbar.getByRole('button', { name: 'Delete' }).click();
  await expect(items).toHaveCount(1);
  await toolbar.getByRole('button', { name: 'Undo' }).click();
  await expect(items).toHaveCount(2);
  await page.keyboard.press('Control+y');
  await expect(items).toHaveCount(1);
});

test('test-only scenario plugs in panels, setup and logging', async ({ page }) => {
  await expect(page.getByText('[probe] Scenario probe ready')).toBeVisible();
  await page.getByRole('button', { name: 'Add probe marker' }).click();
  await expect(page.getByRole('listbox', { name: 'Scene entities' }).getByRole('button', { name: /Probe marker/ })).toBeVisible();
  await expect(page.getByText(/Scenarios: .*Scenario probe/)).toBeVisible();
});

test('scenario APIs reach the scenario runtime wherever this stack runs it, and keep records', async ({ page }) => {
  await expect(page.getByText('[probe] Scenario probe ready')).toBeVisible();
  const result = await page.evaluate(async () => {
    const api = window.app!;
    const ping = await api.scenarioApi.get<{ pong: boolean; where: string }>('scenario-probe', 'ping');
    await api.scenarioApi.call('scenario-probe', 'POST', 'notes/n1', { text: 'hello' });
    const { notes } = await api.scenarioApi.get<{ notes: { id: string; text: string }[] }>('scenario-probe', 'notes');
    return { ping, notes };
  });
  // With apps/server, /api/health answers JSON; frontend-only previews answer with the page itself.
  const expectedWhere = await page.evaluate(async () => (((await fetch('/api/health')).headers.get('content-type') ?? '').includes('json') ? 'server' : 'browser'));
  expect(result.ping).toEqual({ pong: true, where: expectedWhere });
  expect(result.notes).toContainEqual({ id: 'n1', text: 'hello' });
});
