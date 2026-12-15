import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createLease,
  createPayment,
  createProperty,
  createTenantAccount,
  createTenantPortalFixture,
  createUnit,
  uiLogin,
  unique,
} from "./helpers";

const staffReadPaths = [
  "/api/properties",
  "/api/tenants",
  "/api/units",
  "/api/leases",
  "/api/maintenance",
  "/api/payments/lease/1",
  "/api/dashboard/summary",
  "/api/dashboard/analytics?days=30",
  "/api/search?q=test",
];

const portalPaths = [
  "/api/tenant-portal/profile",
  "/api/tenant-portal/leases",
  "/api/tenant-portal/payments",
  "/api/tenant-portal/rent-summary",
  "/api/tenant-portal/maintenance",
];

test.describe("Authorization matrix", () => {
  test("anonymous callers get 401 across staff, portal, admin and invitation surfaces", async ({
    request,
  }) => {
    for (const path of [
      ...staffReadPaths,
      ...portalPaths,
      "/api/admin/audit",
      "/api/tenant-invitations",
      "/api/exports/audit",
      "/api/auth/me",
    ]) {
      expect((await request.get(path)).status(), path).toBe(401);
    }
    expect((await request.post("/api/properties", { data: {} })).status()).toBe(401);
    expect((await request.post("/api/tenant-portal/maintenance", { data: {} })).status()).toBe(401);
  });

  test("tenant accounts are forbidden from every staff surface", async ({ request }) => {
    const account = await createTenantAccount(request);
    const headers = authHeaders(account.token);

    for (const path of [
      ...staffReadPaths,
      "/api/admin/audit",
      "/api/tenant-invitations",
      "/api/exports/audit",
    ]) {
      expect((await request.get(path, { headers })).status(), path).toBe(403);
    }

    expect(
      (
        await request.post("/api/properties", {
          headers,
          data: { name: unique("Nope") },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/payments", { headers, data: { leaseId: 1, amount: 1, method: 1 } })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/tenant-invitations", {
          headers,
          data: { tenantId: account.tenant.id },
        })
      ).status(),
    ).toBe(403);
    expect((await request.delete("/api/properties/1", { headers })).status()).toBe(403);
  });

  test("staff accounts are forbidden from tenant portal surfaces", async ({ request }) => {
    const adminToken = await apiLogin(request);
    const headers = authHeaders(adminToken);

    for (const path of portalPaths) {
      expect((await request.get(path, { headers })).status(), path).toBe(403);
    }
    expect(
      (
        await request.put("/api/tenant-portal/profile", {
          headers,
          data: { phone: "555-9999" },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/tenant-portal/maintenance", {
          headers,
          data: { unitId: 1, title: unique("Nope") },
        })
      ).status(),
    ).toBe(403);
  });

  test("each tenant only ever sees their own portal data", async ({ request }) => {
    const adminToken = await apiLogin(request);
    const propertyB = await createProperty(request, adminToken, unique("OtherProperty"));
    const unitB = await createUnit(request, adminToken, propertyB.id);
    const tenantB = await createTenantAccount(request);
    const leaseB = await createLease(request, adminToken, unitB.id, tenantB.tenant.id);
    const paymentB = await createPayment(request, adminToken, leaseB.id, 777);

    const fixtureA = await createTenantPortalFixture(request);
    const headersA = authHeaders(fixtureA.account.token);

    const leases = await (
      await request.get("/api/tenant-portal/leases", { headers: headersA })
    ).json();
    expect(leases.map((lease: { id: number }) => lease.id)).toEqual([fixtureA.lease.id]);

    const payments = await (
      await request.get("/api/tenant-portal/payments", { headers: headersA })
    ).json();
    expect(payments.items.map((payment: { id: number }) => payment.id)).not.toContain(paymentB.id);
    expect(payments.total).toBe(payments.items.length);

    const summary = await (
      await request.get("/api/tenant-portal/rent-summary", { headers: headersA })
    ).json();
    expect(summary.map((entry: { leaseId: number }) => entry.leaseId)).toEqual([fixtureA.lease.id]);

    // A cannot file maintenance against B's unit.
    const forged = await request.post("/api/tenant-portal/maintenance", {
      headers: headersA,
      data: { unitId: unitB.id, title: unique("Forged"), description: "not my unit" },
    });
    expect(forged.status()).toBe(400);
    expect((await forged.json()).detail).toContain("active leases");
  });

  test("portal endpoints ignore forged tenant identifiers", async ({ request }) => {
    const other = await createTenantAccount(request);
    const fixture = await createTenantPortalFixture(request);
    const headers = authHeaders(fixture.account.token);

    const withQuery = await request.get(`/api/tenant-portal/profile?tenantId=${other.tenant.id}`, {
      headers,
    });
    expect((await withQuery.json()).tenantId).toBe(fixture.account.tenant.id);

    const updated = await request.put("/api/tenant-portal/profile", {
      headers,
      data: { phone: "555-7777", tenantId: other.tenant.id },
    });
    expect(updated.status(), await updated.text()).toBe(200);
    const body = await updated.json();
    expect(body.tenantId).toBe(fixture.account.tenant.id);
    expect(body.phone).toBe("555-7777");
  });

  test("tenant UI routes redirect away from staff areas and staff routes redirect away from the portal", async ({
    page,
    request,
  }) => {
    const account = await createTenantAccount(request);
    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );

    for (const route of [
      "/",
      "/properties",
      "/tenants",
      "/payments",
      "/invitations",
      "/admin/audit",
      "/documents",
    ]) {
      // "/" renders the portal for tenants; staff routes bounce to /tenant.
      await page.goto(route);
      await expect(page.getByRole("heading", { name: "My tenant portal" }), route).toBeVisible();
    }
    await expect(page.locator("aside").getByRole("link", { name: "My portal" })).toBeVisible();
    await expect(page.locator("aside").getByRole("link", { name: "Properties" })).toHaveCount(0);
    await expect(page.locator("aside").getByRole("link", { name: "Invitations" })).toHaveCount(0);
    await expect(page.locator("aside").getByRole("link", { name: "Audit" })).toHaveCount(0);
    await expect(
      page.locator("aside").getByRole("link", { name: "Documents" }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Logout" }).click();
    await uiLogin(page);
    await page.goto("/tenant");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  });

  test("tenant cannot access exports audit endpoint via %20 path", async ({ request }) => {
    const account = await createTenantAccount(request);
    const headers = authHeaders(account.token);

    const response = await request.get("/api/exports/%20audit", { headers });
    expect(response.status()).not.toBe(200);
    expect([400, 403]).toContain(response.status());
  });
});
