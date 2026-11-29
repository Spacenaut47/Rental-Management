import { expect, test } from '@playwright/test';
import { openCommandPalette, uiLogin, unique } from './helpers';

test.describe('Command palette', () => {
  test('navigates to Audit and closes with Escape', async ({ page }) => {
    await uiLogin(page);
    await openCommandPalette(page);

    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await palette.getByRole('textbox', { name: 'Search commands' }).fill('audit');
    await expect(palette.getByRole('option', { name: /Audit/ })).toBeVisible();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/admin\/audit$/);
    await expect(page.getByRole('heading', { name: 'Admin • Audit' })).toBeVisible();

    await openCommandPalette(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Command palette' })).toHaveCount(0);
  });

  test('does not offer Audit to a tenant account', async ({ page, request }) => {
    const username = unique('palettetenant');
    const password = 'Viewer@12345';
    const registration = await request.post('/api/auth/register', {
      data: { username, email: `${username}@test.local`, password },
    });
    expect(registration.status(), await registration.text()).toBe(200);

    await uiLogin(page, { usernameOrEmail: username, password });
    await openCommandPalette(page);

    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await palette.getByRole('textbox', { name: 'Search commands' }).fill('audit');
    await expect(palette.getByRole('option', { name: /Audit/ })).toHaveCount(0);
  });
});
