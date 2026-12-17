import { expect, test } from '@playwright/test';
import { apiFetch, appConfig, openFresh, signIn } from './helpers';

// Sign-in and roles; skipped automatically for projects without sign-in.
test.skip(!appConfig.auth, 'This project has no sign-in.');

test('the app and the API require sign-in', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Sign in with/ })).toBeVisible();
  expect((await request.get(`/api/scenes/${appConfig.sceneId}`)).status()).toBe(401);
  expect((await request.get('/api/health')).status()).toBe(200);
});

test('signing in shows the user and their role, and signing out returns to the sign-in screen', async ({ page }) => {
  await openFresh(page, 'operator');
  const menu = page.getByTestId('user-menu');
  await expect(menu).toContainText(/Olga Operator|operator/);
  await menu.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: /^Sign in with/ })).toBeVisible({ timeout: 20_000 });
});

test.describe('roles', () => {
  test.skip(!appConfig.rbac, 'Role-based authorization is off: every signed-in user can do everything.');

  test('a viewer can look but not change anything', async ({ page }) => {
    await openFresh(page, 'operator'); // make sure the sample scene exists
    await page.context().clearCookies();
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/');
    await signIn(page, 'viewer');
    await expect(page.getByText('View only')).toBeVisible();
    const toolbar = page.getByRole('toolbar', { name: 'Main toolbar' });
    await expect(toolbar.getByRole('button', { name: /^Add/ })).toBeDisabled();
    const res = await apiFetch(page, 'PUT', `/api/scenes/${appConfig.sceneId}`, { scene: { version: 1, entities: {}, settings: { showFps: true } } });
    expect(res.status).toBe(403);
    expect((await apiFetch(page, 'GET', `/api/scenes/${appConfig.sceneId}`)).status).toBe(200);
  });

  test('an operator can change things but not delete scenes; an admin can', async ({ page }) => {
    await openFresh(page, 'operator');
    await expect(page.getByRole('toolbar', { name: 'Main toolbar' }).getByRole('button', { name: /^Add/ })).toBeEnabled();
    expect((await apiFetch(page, 'DELETE', '/api/scenes/does-not-exist')).status).toBe(403);

    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/');
    await signIn(page, 'admin');
    expect((await apiFetch(page, 'DELETE', '/api/scenes/does-not-exist')).status).toBe(404);
  });
});
