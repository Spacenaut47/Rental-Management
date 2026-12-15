import { expect, test } from "@playwright/test";
import {
  apiLogin,
  createLease,
  createProperty,
  createTenant,
  createTenantAccount,
  createUnit,
  uiLogin,
} from "./helpers";

const listFailureCases = [
  { path: "/properties", apiPath: "/api/properties", message: "Failed to load properties." },
  { path: "/tenants", apiPath: "/api/tenants", message: "Failed to load tenants." },
  { path: "/units", apiPath: "/api/units", message: "Failed to load units." },
  { path: "/leases", apiPath: "/api/leases", message: "Failed to load leases." },
  {
    path: "/payments",
    apiPath: "/api/payments/lease/",
    message: "Failed to load payments.",
  },
  {
    path: "/maintenance",
    apiPath: "/api/maintenance",
    message: "Failed to load requests.",
  },
  { path: "/admin/audit", apiPath: "/api/admin/audit", message: "Failed to load audit." },
];

test.describe("List page error states", () => {
  for (const { path, apiPath, message } of listFailureCases) {
    test(`${path} reports a failed list request`, async ({ page, request }) => {
      if (path === "/payments") {
        const token = await apiLogin(request);
        const property = await createProperty(request, token);
        const unit = await createUnit(request, token, property.id);
        const tenant = await createTenant(request, token);
        await createLease(request, token, unit.id, tenant.id);
      }

      await uiLogin(page);
      await page.route(`**${apiPath}*`, (route) =>
        route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ message: "Simulated service failure." }),
        }),
      );
      await page.goto(path);

      await expect(page.getByText(message, { exact: true })).toBeVisible();
    });
  }

  test("audit page explains when there are no entries", async ({ page }) => {
    await uiLogin(page);
    await page.route("**/api/admin/audit*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20 }),
      }),
    );
    await page.goto("/admin/audit");

    await expect(page.getByText("No audit entries.", { exact: true })).toBeVisible();
  });

  test("documents reports a failed list request", async ({ page }) => {
    await uiLogin(page);
    await page.route("**/api/documents**", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "Simulated service failure." }),
      }),
    );
    await page.goto("/documents");

    await expect(page.getByRole("alert")).toContainText("Simulated service failure.");
  });

  test("invitations report a failed list request", async ({ page }) => {
    await uiLogin(page);
    await page.route("**/api/tenant-invitations**", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "Simulated service failure." }),
      }),
    );
    await page.goto("/invitations");

    await expect(page.getByRole("alert")).toContainText("Simulated service failure.");
  });

  test("tenant portal reports failed portal requests", async ({ page, request }) => {
    const account = await createTenantAccount(request);
    await page.route("**/api/tenant-portal/**", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "Simulated service failure." }),
      }),
    );

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );

    await expect(page.getByRole("alert").first()).toContainText("Simulated service failure.");
    await expect(page.getByRole("heading", { name: "My tenant portal" })).toBeVisible();
  });
});
