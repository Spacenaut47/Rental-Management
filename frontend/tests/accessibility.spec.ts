import { expect, test } from '@playwright/test';
import { apiLogin, createProperty, uiLogin } from './helpers';

test.describe('Accessibility', () => {
  test('properties page controls have accessible names and landmarks', async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);

    await uiLogin(page);
    await page.goto('/properties');
    await expect(page.locator('li', { hasText: property.name })).toBeVisible();

    await expect(page.getByRole('button', { name: 'Add Property' })).toHaveAccessibleName(/.+/);
    await expect(page.getByRole('button', { name: 'Filter properties' })).toHaveAccessibleName(/.+/);

    const deleteButtons = page.locator('ul > li').getByRole('button', { name: /^Delete property / });
    for (const button of await deleteButtons.all()) {
      await expect(button).toBeVisible();
      await expect(button).toHaveAccessibleName(/.+/);
    }

    await page.getByRole('button', { name: 'Filter properties' }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Close dialog' })).toHaveAccessibleName(/.+/);

    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  });
});
