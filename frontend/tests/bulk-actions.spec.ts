import { expect, test } from "@playwright/test";
import {
  apiLogin,
  confirmDelete,
  createLease,
  createMaintenance,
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
