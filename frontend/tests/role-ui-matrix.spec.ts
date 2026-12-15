import { expect, test, type Page } from "@playwright/test";

type RoleUser = {
  userId: number;
  username: string;
  email: string;
  role: "Staff" | "Manager";
};

const staffUser: RoleUser = {
  userId: 99,
  username: "e2e-staff",
  email: "staff@test.local",
  role: "Staff",
};

const managerUser: RoleUser = {
  userId: 98,
  username: "e2e-manager",
  email: "manager@test.local",
  role: "Manager",
};

// The auth slice hydrates from localStorage at module load, so seed the
// stubbed session on the login page and then let the next navigation pick it up.
async function seedRole(page: Page, role: RoleUser) {
  await page.goto("/login");
  await page.evaluate(
    ({ token, user }) => {
      localStorage.setItem("rm_token", token);
      localStorage.setItem("rm_user", JSON.stringify(user));
    },
    { token: "e2e-stub-token", user: role },
  );
}

function paged<T>(items: T[]) {
  return { items, total: items.length, page: 1, pageSize: 20 };
}

const property = {
  id: 1,
  name: "Stub Property",
  addressLine1: "1 Main St",
  addressLine2: null,
  city: "Testville",
  state: "TS",
  zip: "00001",
  country: "US",
};
const tenant = {
  id: 1,
  firstName: "Stub",
  lastName: "Tenant",
  email: "tenant@test.local",
  phone: "555-0100",
};
const unit = {
  id: 1,
  propertyId: 1,
  unitNumber: "101",
  bedrooms: 2,
  bathrooms: 1,
  rent: 1200,
  squareFeet: 800,
};
const lease = {
  id: 1,
  unitId: 1,
  tenantId: 1,
  monthlyRent: 1200,
  securityDeposit: 1200,
  storedIsActive: true,
  startDateUtc: "2020-01-01T00:00:00Z",
  endDateUtc: "2035-01-01T00:00:00Z",
};
const payment = {
  id: 1,
  leaseId: 1,
  amount: 1200,
  method: 1,
  paidOnUtc: "2026-01-01T00:00:00Z",
  reference: "STUB-REF",
  notes: "",
};
const maintenance = {
  id: 1,
  propertyId: 1,
  unitId: 1,
  title: "Leaky tap",
  priority: 2,
  status: 1,
  createdAtUtc: "2026-01-01T00:00:00Z",
};
const agreement = {
  id: 1,
  leaseId: 1,
  status: "Draft",
  version: 1,
  propertyName: "Stub Property",
  unitNumber: "101",
  tenantName: "Stub Tenant",
  tenantEmail: "tenant@test.local",
  monthlyRent: 1200,
  securityDeposit: 1200,
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2027-01-01T00:00:00Z",
  paymentDueDay: 1,
  termsText: "Standard stub terms",
  contentSha256: "stub-sha",
  createdBy: "e2e-staff",
  createdAtUtc: "2026-01-01T00:00:00Z",
  managerSignerName: null,
  managerSignedAtUtc: null,
  tenantSignerName: null,
  tenantSignedAtUtc: null,
};

async function stubApi(page: Page, withItems = false) {
  return page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });

    if (path === "/api/properties") return json(paged(withItems ? [property] : []));
    if (path === "/api/tenants") return json(paged(withItems ? [tenant] : []));
    if (path === "/api/units") return json(paged(withItems ? [unit] : []));
    if (path === "/api/leases") return json(paged(withItems ? [lease] : []));
    if (path === "/api/payments") return json(paged(withItems ? [payment] : []));
    if (path === "/api/payments/lease/1/total") return json(withItems ? 1200 : 0);
    if (path === "/api/payments/lease/1") return json(paged(withItems ? [payment] : []));
    if (path === "/api/maintenance") return json(paged(withItems ? [maintenance] : []));
    if (path === "/api/documents") return json(paged([agreement]));
    if (path === "/api/documents/1") return json(agreement);
    if (path === "/api/tenant-invitations") return json(paged([]));
    if (path === "/api/admin/audit") return json(paged([]));
    if (path === "/api/dashboard/summary")
      return json({
        properties: 1,
        tenants: 1,
        units: 1,
        occupiedUnits: 1,
        activeLeases: 1,
        openMaintenance: 0,
        totalPayments: 1200,
        monthlyRent: 1200,
      });
    if (path === "/api/dashboard/analytics")
      return json({
        days: 30,
        collected: 1200,
        previousCollected: 0,
        changePercent: 0,
        occupancyRate: 100,
        leasesExpiringSoon: 0,
        revenueTrend: [],
        maintenanceByStatus: [],
      });

    // Any other API call must not reach the real backend: a 401 there would
    // trip the auto-logout interceptor and invalidate the stubbed session.
    return json({});
  });
}

const staffListRoutes = ["/properties", "/tenants", "/units", "/leases", "/payments"];

test.describe("UI authorization matrix — Staff role", () => {
  test("staff cannot see write controls on staff list pages", async ({ page }) => {
    await seedRole(page, staffUser);
    await stubApi(page, true);

    for (const route of staffListRoutes) {
      await page.goto(route);
      await expect(page.getByRole("button", { name: /Add/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Edit/ })).toHaveCount(0);
      await expect(page.locator("input[type='checkbox']")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Delete/ })).toHaveCount(0);
      // Row content remains visible even though the write controls do not.
      await expect(page.locator("main ul.list > li")).toHaveCount(1);
    }
  });

  test("staff sees read-only draft on /documents", async ({ page }) => {
    await seedRole(page, staffUser);
    await stubApi(page, true);

    await page.goto("/documents");
    await page.getByRole("button", { name: "Open agreement 1" }).click();
    await expect(page.getByText("Term", { exact: true })).toBeVisible();
    await expect(page.locator("#doc-start")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Save draft/ })).toHaveCount(0);
  });

  test("staff can add maintenance but cannot edit or delete", async ({ page }) => {
    await seedRole(page, staffUser);
    await stubApi(page);

    await page.goto("/maintenance");
    await expect(page.getByRole("button", { name: /Add request/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Edit request/ })).toHaveCount(0);
    await expect(page.locator("input[type='checkbox']")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Mark request/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  });

  test("staff visiting /invitations redirects to /", async ({ page }) => {
    await seedRole(page, staffUser);
    await stubApi(page);

    await page.goto("/invitations");
    await expect(page).toHaveURL(/\/$/);
  });

  test("staff visiting /admin/audit redirects to /", async ({ page }) => {
    await seedRole(page, staffUser);
    await stubApi(page);

    await page.goto("/admin/audit");
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("UI authorization matrix — Manager role", () => {
  test("manager can add and edit but not delete on staff list pages", async ({ page }) => {
    await seedRole(page, managerUser);
    await stubApi(page, true);

    for (const route of staffListRoutes) {
      await page.goto(route);
      await expect(page.getByRole("button", { name: /Add/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /Edit/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /Delete/ })).toHaveCount(0);
      await expect(page.locator("input[type='checkbox']")).toHaveCount(0);
    }
  });

  test("manager can update maintenance but cannot delete", async ({ page }) => {
    await seedRole(page, managerUser);
    await stubApi(page, true);

    await page.goto("/maintenance");
    await expect(page.locator("input[type='checkbox']")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Mark request 1 in progress" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mark request 1 resolved" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  });

  test("manager visiting /admin/audit redirects to /", async ({ page }) => {
    await seedRole(page, managerUser);
    await stubApi(page);

    await page.goto("/admin/audit");
    await expect(page).toHaveURL(/\/$/);
  });
});
