import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createLease,
  createPaymentWithDate,
  createProperty,
  createTenantAccount,
  createUnit,
  uiLogin,
  utcDate,
} from "./helpers";

const DAY = 86_400_000;

function firstOfMonthUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

/** Mirrors RentAccrualCalculator for the first (possibly prorated) month. */
function prorated(start: Date, monthlyRent: number): number {
  const daysInMonth = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const monthEnd = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const occupiedDays = Math.round((monthEnd.getTime() - start.getTime()) / DAY);
  return Math.round(((monthlyRent * occupiedDays) / daysInMonth) * 100) / 100;
}

async function rentSummary(request: APIRequestContext, token: string) {
  const response = await request.get("/api/tenant-portal/rent-summary", {
    headers: authHeaders(token),
  });
  expect(response.status(), await response.text()).toBe(200);
  const body = await response.json();
  expect(body).toHaveLength(1);
  return body[0];
}

async function portalFixture(
  request: APIRequestContext,
  leaseStart: string,
  leaseEnd: string,
  monthlyRent: number,
) {
  const adminToken = await apiLogin(request);
  const property = await createProperty(request, adminToken);
  const unit = await createUnit(request, adminToken, property.id);
  const account = await createTenantAccount(request);
  const lease = await createLease(request, adminToken, unit.id, account.tenant.id, {
    startDateUtc: leaseStart,
    endDateUtc: leaseEnd,
    monthlyRent,
  });
  return { adminToken, property, unit, account, lease };
}

test.describe("Rent lifecycle", () => {
  test("accrues a full month from the 1st and excludes future charges", async ({ request }) => {
    const start = firstOfMonthUtc(new Date());
    const end = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 2, 1),
    ).toISOString();
    const { account } = await portalFixture(request, start.toISOString(), end, 1000);

    const summary = await rentSummary(request, account.token);
    expect(summary.isComplete).toBe(true);
    expect(summary.totalCharged).toBe(1000);
    expect(summary.totalPaid).toBe(0);
    expect(summary.balanceDue).toBe(1000);
    expect(summary.creditBalance).toBe(0);
    // Next month's charge is not yet due.
    expect(summary.charges).toHaveLength(1);
  });

  test("prorates the first partial month and allocates payments oldest-first", async ({
    request,
  }) => {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 16));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 16));
    const monthlyRent = 3100;
    const { adminToken, account, lease } = await portalFixture(
      request,
      start.toISOString(),
      end.toISOString(),
      monthlyRent,
    );

    const firstCharge = prorated(start, monthlyRent);
    const expectedTotal = Math.round((firstCharge + monthlyRent) * 100) / 100;

    let summary = await rentSummary(request, account.token);
    expect(summary.totalCharged).toBe(expectedTotal);
    expect(summary.charges[0].amount).toBe(firstCharge);
    expect(summary.charges[1].amount).toBe(monthlyRent);

    const paymentAmount = Math.round(firstCharge / 2);
    await createPaymentWithDate(request, adminToken, lease.id, paymentAmount, utcDate(-1));

    summary = await rentSummary(request, account.token);
    expect(summary.totalPaid).toBe(paymentAmount);
    expect(summary.balanceDue).toBe(Math.round((expectedTotal - paymentAmount) * 100) / 100);
    expect(summary.charges[0].paid).toBe(paymentAmount);
    expect(summary.charges[1].paid).toBe(0);
  });

  test("overpayment becomes credit rather than a negative balance", async ({ request }) => {
    const start = firstOfMonthUtc(new Date());
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const { adminToken, account, lease } = await portalFixture(
      request,
      start.toISOString(),
      end.toISOString(),
      1000,
    );

    await createPaymentWithDate(request, adminToken, lease.id, 1500, utcDate(0));

    const summary = await rentSummary(request, account.token);
    expect(summary.totalCharged).toBe(1000);
    expect(summary.totalPaid).toBe(1500);
    expect(summary.balanceDue).toBe(0);
    expect(summary.creditBalance).toBe(500);
  });

  test("tenant portal shows the balance and recorded payments", async ({ page, request }) => {
    const start = firstOfMonthUtc(new Date());
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const { adminToken, account, lease } = await portalFixture(
      request,
      start.toISOString(),
      end.toISOString(),
      1000,
    );
    const payment = await createPaymentWithDate(request, adminToken, lease.id, 250, utcDate(0));

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );

    const balance = page.getByRole("region", { name: "Rent balance" });
    await expect(balance.getByText("Balance due")).toBeVisible();
    await expect(balance).toContainText("$750.00");
    await expect(balance).toContainText("$1,000.00");

    const history = page.getByRole("region", { name: "Payment history" });
    await expect(history).toContainText(payment.reference);
    await expect(history).toContainText("$250.00");
    await expect(history).toContainText("Bank transfer");
  });

  test("a lease that has not started accrues nothing yet but is listed", async ({ request }) => {
    const { account } = await portalFixture(request, utcDate(7), utcDate(37), 1000);

    const summary = await rentSummary(request, account.token);
    expect(summary.totalCharged).toBe(0);
    expect(summary.balanceDue).toBe(0);

    const leases = await request.get("/api/tenant-portal/leases", {
      headers: authHeaders(account.token),
    });
    const body = await leases.json();
    expect(body[0].isActive).toBe(false);
  });

  test("deactivating a lease stops accrual at the termination date", async ({ request }) => {
    const now = new Date();
    const start = firstOfMonthUtc(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)),
    );
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const monthlyRent = 3000;
    const { adminToken, account, lease } = await portalFixture(
      request,
      start.toISOString(),
      end.toISOString(),
      monthlyRent,
    );

    const before = await rentSummary(request, account.token);
    expect(before.isComplete).toBe(true);
    expect(before.totalCharged).toBe(6000);
    expect(before.charges).toHaveLength(2);

    const toggle = await request.post(`/api/leases/${lease.id}/toggle-active`, {
      headers: authHeaders(adminToken),
    });
    expect(toggle.status(), await toggle.text()).toBe(200);
    const toggled = await toggle.json();
    expect(toggled.storedIsActive).toBe(false);

    const after = await rentSummary(request, account.token);
    expect(after.isComplete).toBe(true);

    const dayOfMonth = now.getUTCDate();
    const daysInMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const expectedCurrentCharge =
      Math.round(((monthlyRent * (dayOfMonth - 1)) / daysInMonth) * 100) / 100;
    const expectedTotal = Math.round((3000 + expectedCurrentCharge) * 100) / 100;

    expect(after.totalCharged).toBeCloseTo(expectedTotal, 2);
    expect(after.charges.length).toBeGreaterThanOrEqual(1);
    expect(after.balanceDue).toBeCloseTo(expectedTotal, 2);
    if (dayOfMonth > 1) {
      expect(after.totalCharged).toBeLessThan(before.totalCharged);
    }
  });
});
