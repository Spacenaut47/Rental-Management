import { expect, test } from '@playwright/test';
import { apiLogin, authHeaders } from './helpers';

test.describe('Dashboard', () => {
  test('serves numeric summary counts to an admin', async ({ request }) => {
    const token = await apiLogin(request);
    const response = await request.get('/api/dashboard/summary', { headers: authHeaders(token) });
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body).toEqual(expect.objectContaining({
      properties: expect.any(Number),
      tenants: expect.any(Number),
      units: expect.any(Number),
      occupiedUnits: expect.any(Number),
      activeLeases: expect.any(Number),
      openMaintenance: expect.any(Number),
      totalPayments: expect.any(Number),
      monthlyRent: expect.any(Number),
    }));
  });

  test('requires authentication for the summary', async ({ request }) => {
    expect((await request.get('/api/dashboard/summary')).status()).toBe(401);
  });
});
