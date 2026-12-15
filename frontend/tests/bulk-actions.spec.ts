import { expect, test } from "@playwright/test";
import {
  apiLogin,
  confirmDelete,
  createLease,
  createMaintenance,
  createPayment,
  createProperty,
  createTenant,
  createUnit,
  expectToast,
  uiLogin,
  unique,
} from "./helpers";

test.describe("Bulk actions and inline edits", () => {
  test("deletes selected properties after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const first = unique("BulkOne");
    const second = unique("BulkTwo");
    await createProperty(request, token, first);
    await createProperty(request, token, second);

    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("checkbox", { name: `Select property ${first}` }).check();
    await page.getByRole("checkbox", { name: `Select property ${second}` }).check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await confirmDelete(page);

    await expectToast(page, /2 properties deleted/i);
    await expect(page.getByRole("button", { name: `Edit property ${first}` })).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Edit property ${second}` })).toHaveCount(0);
  });

  test("cancels a bulk tenant delete without removing rows", async ({ page, request }) => {
    const token = await apiLogin(request);
    const tenant = await createTenant(request, token, `${unique("bulk-cancel")}@test.local`, {
      firstName: "Bulk",
      lastName: unique("Cancel"),
    });

    await uiLogin(page);
    await page.goto("/tenants");
    const checkbox = page.getByRole("checkbox", {
      name: `Select tenant ${tenant.firstName} ${tenant.lastName}`,
    });
    await checkbox.check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();

    await expect(checkbox).toBeChecked();
    await expect(page.locator("main ul.list > li", { hasText: tenant.email })).toBeVisible();
  });

  test("deletes selected tenants after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const first = await createTenant(request, token, `${unique("bulk-a")}@test.local`, {
      firstName: "Bulk",
      lastName: unique("Alpha"),
    });
    const second = await createTenant(request, token, `${unique("bulk-b")}@test.local`, {
      firstName: "Bulk",
      lastName: unique("Beta"),
    });

    await uiLogin(page);
    await page.goto("/tenants");
    await page
      .getByRole("checkbox", { name: `Select tenant ${first.firstName} ${first.lastName}` })
      .check();
    await page
      .getByRole("checkbox", { name: `Select tenant ${second.firstName} ${second.lastName}` })
      .check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await confirmDelete(page);

    await expectToast(page, /2 tenants deleted/i);
    await expect(page.locator("main ul.list > li", { hasText: first.email })).toHaveCount(0);
    await expect(page.locator("main ul.list > li", { hasText: second.email })).toHaveCount(0);
  });

  test("deletes selected units after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const first = await createUnit(request, token, property.id);
    const second = await createUnit(request, token, property.id);

    await uiLogin(page);
    await page.goto("/units");
    await page.getByRole("checkbox", { name: `Select unit ${first.unitNumber}` }).check();
    await page.getByRole("checkbox", { name: `Select unit ${second.unitNumber}` }).check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await confirmDelete(page);

    await expectToast(page, /2 units deleted/i);
    await expect(page.locator("main ul.list > li", { hasText: first.unitNumber })).toHaveCount(0);
    await expect(page.locator("main ul.list > li", { hasText: second.unitNumber })).toHaveCount(0);
  });

  test("deletes selected leases after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const tenant = await createTenant(request, token);
    const firstUnit = await createUnit(request, token, property.id);
    const secondUnit = await createUnit(request, token, property.id);
    const first = await createLease(request, token, firstUnit.id, tenant.id);
    const second = await createLease(request, token, secondUnit.id, tenant.id);

    await uiLogin(page);
    await page.goto("/leases");
    await page.getByRole("checkbox", { name: `Select lease ${first.id}` }).check();
    await page.getByRole("checkbox", { name: `Select lease ${second.id}` }).check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await confirmDelete(page);

    await expectToast(page, /2 leases deleted/i);
    await expect(
      page.locator("main ul.list > li", { hasText: `Unit #${firstUnit.id}` }),
    ).toHaveCount(0);
    await expect(
      page.locator("main ul.list > li", { hasText: `Unit #${secondUnit.id}` }),
    ).toHaveCount(0);
  });

  test("deletes selected payments after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);
    const first = await createPayment(request, token, lease.id, 111);
    const second = await createPayment(request, token, lease.id, 222);

    await uiLogin(page);
    await page.goto("/payments");
    await page.getByRole("button", { name: "Filter payments" }).click();
    await page.selectOption("#payments-leaseId", String(lease.id));
    await page.getByRole("button", { name: "Load payments" }).click();
    await page.getByRole("checkbox", { name: `Select payment ${first.id}` }).check();
    await page.getByRole("checkbox", { name: `Select payment ${second.id}` }).check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await confirmDelete(page);

    await expectToast(page, /2 payments deleted/i);
    await expect(
      page.locator("main ul.list > li", { hasText: `Payment #${first.id}` }),
    ).toHaveCount(0);
    await expect(
      page.locator("main ul.list > li", { hasText: `Payment #${second.id}` }),
    ).toHaveCount(0);
  });

  test("deletes selected maintenance requests after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const first = await createMaintenance(request, token, property.id);
    const second = await createMaintenance(request, token, property.id);

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("checkbox", { name: `Select request ${first.id}` }).check();
    await page.getByRole("checkbox", { name: `Select request ${second.id}` }).check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await confirmDelete(page);

    await expectToast(page, /2 requests deleted/i);
    await expect(page.locator("main ul.list > li", { hasText: first.title })).toHaveCount(0);
    await expect(page.locator("main ul.list > li", { hasText: second.title })).toHaveCount(0);
  });

  test("reports a partial bulk failure and keeps the failed row", async ({ page, request }) => {
    const token = await apiLogin(request);
    const succeeded = await createTenant(request, token, `${unique("partial-ok")}@test.local`, {
      firstName: "Bulk",
      lastName: unique("Succeeded"),
    });
    const failed = await createTenant(request, token, `${unique("partial-fail")}@test.local`, {
      firstName: "Bulk",
      lastName: unique("Failed"),
    });

    await page.route(new RegExp(`/api/tenants/${failed.id}$`), (route) => {
      if (route.request().method() !== "DELETE") return route.continue();
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Tenant is referenced by leases." }),
      });
    });

    await uiLogin(page);
    await page.goto("/tenants");
    await page
      .getByRole("checkbox", { name: `Select tenant ${succeeded.firstName} ${succeeded.lastName}` })
      .check();
    await page
      .getByRole("checkbox", { name: `Select tenant ${failed.firstName} ${failed.lastName}` })
      .check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await confirmDelete(page);

    await expectToast(page, "Deleted 1 of 2 tenants; 1 failed.");
    await expect(page.locator("main ul.list > li", { hasText: succeeded.email })).toHaveCount(0);
    await expect(page.locator("main ul.list > li", { hasText: failed.email })).toBeVisible();
  });

  test("clears the bulk selection when a filter is applied", async ({ page, request }) => {
    const token = await apiLogin(request);
    const selected = await createTenant(request, token, `${unique("sel-a")}@test.local`, {
      firstName: "Bulk",
      lastName: unique("Selected"),
    });
    const other = await createTenant(request, token, `${unique("sel-b")}@test.local`, {
      firstName: "Bulk",
      lastName: unique("Other"),
    });

    await uiLogin(page);
    await page.goto("/tenants");
    await page
      .getByRole("checkbox", { name: `Select tenant ${selected.firstName} ${selected.lastName}` })
      .check();
    await expect(page.getByRole("toolbar", { name: "Bulk actions" })).toBeVisible();

    await page.getByRole("button", { name: "Filter tenants" }).click();
    await page.fill("#tenant-search", other.email);
    await page.getByRole("button", { name: "Search tenants" }).click();

    await expect(page.getByRole("toolbar", { name: "Bulk actions" })).toHaveCount(0);
    await expect(page.locator("main ul.list > li", { hasText: other.email })).toBeVisible();
  });

  test("marks selected maintenance requests in progress", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const title = unique("BulkLeak");
    const requestItem = await createMaintenance(request, token, property.id, undefined, title);

    await uiLogin(page);
    await page.goto("/maintenance");
    await page.getByRole("checkbox", { name: `Select request ${requestItem.id}` }).check();
    await page.getByRole("button", { name: "Mark selected in progress" }).click();

    await expectToast(page, /1 request marked in progress/i);
  });

  test("toggles a lease from active to inactive inline", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const tenant = await createTenant(request, token);
    const unit = await createUnit(request, token, property.id);
    const lease = await createLease(request, token, unit.id, tenant.id);

    await uiLogin(page);
    await page.goto("/leases");
    await page.getByRole("button", { name: `Deactivate lease ${lease.id}` }).click();

    await expectToast(page, /lease deactivated/i);
    await expect(page.getByRole("button", { name: `Activate lease ${lease.id}` })).toBeVisible();
  });
});
