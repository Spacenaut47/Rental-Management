import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createLease,
  createPayment,
  createProperty,
  createTenant,
  createUnit,
  uiLogin,
} from "./helpers";

async function leaseFixture(request: APIRequestContext, token: string) {
  const property = await createProperty(request, token);
  const unit = await createUnit(request, token, property.id);
  const tenant = await createTenant(request, token);
  return createLease(request, token, unit.id, tenant.id);
}

test.describe("Payments", () => {
  test("records a payment and updates the total in the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);

    await uiLogin(page);
    await page.goto("/payments");
    await page.selectOption("#payments-lease-switcher", String(lease.id));
    await page.getByRole("button", { name: "Add Payment" }).click();
    await page.fill("#payment-amount", "321.50");
    // Pin the date to yesterday (UTC): the form's local "today" sent as
    // T00:00:00Z can be in the future for UTC+ browsers just after midnight.
    await page.fill(
      "#payment-paid-on",
      new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    );
    await page.selectOption("#payment-method", "2");
    await page.fill("#payment-ref", "CARD-TEST");
    await page.getByRole("button", { name: "Record Payment" }).click();

    await expect(page.locator("main tbody tr", { hasText: "$321.50" })).toBeVisible();
    await expect(page.getByText("Total paid: $321.50")).toBeVisible();
  });

  test("deletes a payment from the UI and refreshes the total", async ({ page, request }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);
    const created = await request.post("/api/payments", {
      headers: authHeaders(token),
      data: { leaseId: lease.id, amount: 125.5, method: 1 },
    });
    expect(created.status(), await created.text()).toBe(201);
    const payment = await created.json();

    await uiLogin(page);
    await page.goto("/payments");
    await page.selectOption("#payments-lease-switcher", String(lease.id));
    await page.getByRole("button", { name: `Delete payment ${payment.id}` }).click();
    await page.getByRole("button", { name: "Confirm delete" }).click();

    await expect(page.locator("main tbody tr", { hasText: payment.code })).toHaveCount(0);
    await expect(page.getByText("Total paid: $0.00")).toBeVisible();
  });

  test("switches the lease context between two leases", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const firstUnit = await createUnit(request, token, property.id);
    const secondUnit = await createUnit(request, token, property.id);
    const firstTenant = await createTenant(request, token);
    const secondTenant = await createTenant(request, token);
    const firstLease = await createLease(request, token, firstUnit.id, firstTenant.id);
    const secondLease = await createLease(request, token, secondUnit.id, secondTenant.id);
    const firstPayment = await createPayment(request, token, firstLease.id, 111);
    const secondPayment = await createPayment(request, token, secondLease.id, 222);

    await uiLogin(page);
    await page.goto("/payments");
    await page.selectOption("#payments-lease-switcher", String(firstLease.id));
    await expect(
      page.getByRole("heading", { name: `Payments for Lease #${firstLease.id}` }),
    ).toBeVisible();
    await expect(page.getByText("Total paid: $111.00")).toBeVisible();
    const firstRow = page.locator("main tbody tr", {
      hasText: firstPayment.code,
    });
    const secondRow = page.locator("main tbody tr", {
      hasText: secondPayment.code,
    });
    await expect(firstRow).toBeVisible();
    await expect(secondRow).toHaveCount(0);

    await page.selectOption("#payments-lease-switcher", String(secondLease.id));
    await expect(
      page.getByRole("heading", { name: `Payments for Lease #${secondLease.id}` }),
    ).toBeVisible();
    await expect(page.getByText("Total paid: $222.00")).toBeVisible();
    await expect(secondRow).toBeVisible();
    await expect(firstRow).toHaveCount(0);
  });

  test("lists leases in the payment selector", async ({ page, request }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);
    await uiLogin(page);
    await page.goto("/payments");
    await expect(
      page.locator("#payments-lease-switcher", {
        has: page.locator(`option[value="${lease.id}"]`),
      }),
    ).toBeVisible();
  });

  test("creates, lists and totals payments through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);

    const create = await request.post("/api/payments", {
      headers: authHeaders(token),
      data: {
        leaseId: lease.id,
        amount: 450.25,
        method: 3,
        reference: "API-1",
        notes: "automated",
      },
    });
    expect(create.status(), await create.text()).toBe(201);
    const payment = await create.json();
    expect(payment.leaseId).toBe(lease.id);

    const list = await request.get(`/api/payments/lease/${lease.id}`, {
      headers: authHeaders(token),
    });
    const body = await list.json();
    expect(body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: payment.id })]),
    );

    const total = await request.get(`/api/payments/lease/${lease.id}/total`, {
      headers: authHeaders(token),
    });
    expect(await total.json()).toBe(450.25);
  });

  test("updates and deletes a payment through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);
    const create = await request.post("/api/payments", {
      headers: authHeaders(token),
      data: { leaseId: lease.id, amount: 100, method: 1 },
    });
    const payment = await create.json();

    const update = await request.put(`/api/payments/${payment.id}`, {
      headers: authHeaders(token),
      data: { amount: 275.5, method: 2, reference: "UPDATED", notes: "edited" },
    });
    expect(update.status(), await update.text()).toBe(200);
    const updated = await update.json();
    expect(updated.amount).toBe(275.5);
    expect(updated.reference).toBe("UPDATED");

    const total = await request.get(`/api/payments/lease/${lease.id}/total`, {
      headers: authHeaders(token),
    });
    expect(await total.json()).toBe(275.5);

    expect(
      (
        await request.delete(`/api/payments/${payment.id}`, { headers: authHeaders(token) })
      ).status(),
    ).toBe(204);
    const remaining = await request.get(`/api/payments/lease/${lease.id}`, {
      headers: authHeaders(token),
    });
    expect((await remaining.json()).items).toEqual([]);
  });

  test("rejects invalid payment updates and missing ids", async ({ request }) => {
    const token = await apiLogin(request);
    const invalid = await request.put("/api/payments/999999", {
      headers: authHeaders(token),
      data: { amount: 0, method: 1 },
    });
    expect(invalid.status()).toBe(400);

    const missing = await request.put("/api/payments/999999", {
      headers: authHeaders(token),
      data: { amount: 10, method: 1 },
    });
    expect(missing.status()).toBe(404);
    expect(
      (await request.delete("/api/payments/999999", { headers: authHeaders(token) })).status(),
    ).toBe(404);
  });

  test("rejects non-positive amounts and missing leases", async ({ request }) => {
    const token = await apiLogin(request);
    const invalidAmount = await request.post("/api/payments", {
      headers: authHeaders(token),
      data: { leaseId: 1, amount: 0, method: 1 },
    });
    expect(invalidAmount.status()).toBe(400);

    const missingLease = await request.post("/api/payments", {
      headers: authHeaders(token),
      data: { leaseId: 999999, amount: 10, method: 1 },
    });
    expect(missingLease.status()).toBe(400);
    expect((await missingLease.json()).detail).toBe("Lease does not exist.");
  });

  test("allows backfilled payments on inactive leases and rejects future dates", async ({
    request,
  }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);
    const deactivated = await request.put(`/api/leases/${lease.id}`, {
      headers: authHeaders(token),
      data: {
        unitId: lease.unitId,
        tenantId: lease.tenantId,
        startDateUtc: lease.startDateUtc,
        endDateUtc: lease.endDateUtc,
        monthlyRent: lease.monthlyRent,
        securityDeposit: lease.securityDeposit,
        isActive: false,
      },
    });
    expect(deactivated.status(), await deactivated.text()).toBe(200);

    const paidOnUtc = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const payment = await request.post("/api/payments", {
      headers: authHeaders(token),
      data: { leaseId: lease.id, amount: 100, method: 1, paidOnUtc },
    });
    expect(payment.status(), await payment.text()).toBe(201);
    expect((await payment.json()).paidOnUtc).toContain(paidOnUtc.slice(0, 10));

    const future = await request.post("/api/payments", {
      headers: authHeaders(token),
      data: {
        leaseId: lease.id,
        amount: 100,
        method: 1,
        paidOnUtc: new Date(Date.now() + 86_400_000).toISOString(),
      },
    });
    expect(future.status()).toBe(400);
  });

  test("returns 404 for payment reads on a missing lease", async ({ request }) => {
    const token = await apiLogin(request);
    expect(
      (await request.get("/api/payments/lease/999999", { headers: authHeaders(token) })).status(),
    ).toBe(404);
    expect(
      (
        await request.get("/api/payments/lease/999999/total", { headers: authHeaders(token) })
      ).status(),
    ).toBe(404);
  });

  test("blocks deleting a lease that has payment history", async ({ request }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);
    expect(
      (
        await request.post("/api/payments", {
          headers: authHeaders(token),
          data: { leaseId: lease.id, amount: 25, method: 1 },
        })
      ).status(),
    ).toBe(201);

    const blocked = await request.delete(`/api/leases/${lease.id}`, {
      headers: authHeaders(token),
    });
    expect(blocked.status()).toBe(409);
    expect((await blocked.json()).detail).toContain("payment history");
  });

  test("protects payment endpoints", async ({ request }) => {
    expect((await request.get("/api/payments/lease/1")).status()).toBe(401);
    expect((await request.post("/api/payments", { data: {} })).status()).toBe(401);
    expect((await request.put("/api/payments/1", { data: {} })).status()).toBe(401);
    expect((await request.delete("/api/payments/1")).status()).toBe(401);
  });

  test("opens printable payment receipt modal, verifies details, and closes", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const lease = await leaseFixture(request, token);
    await createPayment(request, token, lease.id, 345);

    await uiLogin(page);
    await page.goto("/payments");
    await page.locator("#payments-lease-switcher").selectOption(String(lease.id));

    const row = page.locator("main tbody tr", { hasText: "$345" }).first();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "View Receipt" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("$345");
    await expect(dialog.getByRole("button", { name: /Print/i })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});
