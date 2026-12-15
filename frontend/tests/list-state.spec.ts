import { expect, test } from "@playwright/test";
import {
  apiLogin,
  createLease,
  createMaintenance,
  createProperty,
  createTenant,
  createUnit,
  uiLogin,
  unique,
} from "./helpers";

test.describe("URL-synced list state", () => {
  test("persists filters and sorting across reloads and clears them", async ({ page, request }) => {
    const token = await apiLogin(request);
    const name = unique("UrlProperty");
    await createProperty(request, token, name);

    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: "Filter properties" }).click();

    const dialog = page.getByRole("dialog", { name: "Filter properties" });
    await dialog.getByLabel("Search").fill(name);
    await dialog.getByLabel("Sort by").selectOption({ label: "Name" });
    await dialog.getByLabel("Direction").selectOption("asc");
    await dialog.getByRole("button", { name: "Apply property filters" }).click();

    await expect(page).toHaveURL(/search=/);
    await expect(page).toHaveURL(/sortBy=name/);
    await expect(page).toHaveURL(/sortDir=asc/);
    await expect(page.getByRole("button", { name: `Edit property ${name}` })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: `Edit property ${name}` })).toBeVisible();

    await page.getByRole("button", { name: "Filter properties" }).click();
    const reloadedDialog = page.getByRole("dialog", { name: "Filter properties" });
    await expect(reloadedDialog.getByLabel("Search")).toHaveValue(name);
    await expect(reloadedDialog.getByLabel("Sort by")).toHaveValue("name");
    await reloadedDialog.getByRole("button", { name: "Clear" }).click();

    await expect(page).not.toHaveURL(/search=/);
    await expect(page).not.toHaveURL(/sortBy=name/);
  });

  test("keeps the unit property filter across reloads", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);

    await uiLogin(page);
    await page.goto(`/units?propertyId=${property.id}`);
    await expect(page).toHaveURL(new RegExp(`propertyId=${property.id}`));
    await expect(page.locator("main ul.list > li", { hasText: unit.unitNumber })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(new RegExp(`propertyId=${property.id}`));
    await expect(page.locator("main ul.list > li", { hasText: unit.unitNumber })).toBeVisible();
  });

  test("keeps the lease active filter across reloads", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    await createLease(request, token, unit.id, tenant.id);

    await uiLogin(page);
    await page.goto("/leases?active=true");
    await expect(page).toHaveURL(/active=true/);
    await expect(page.locator("main ul.list > li", { hasText: `Unit #${unit.id}` })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/active=true/);
    await expect(page.locator("main ul.list > li", { hasText: `Unit #${unit.id}` })).toBeVisible();
  });

  test("keeps maintenance sort params across reloads", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const title = unique("SortedLeak");
    await createMaintenance(request, token, property.id, undefined, title);

    await uiLogin(page);
    await page.goto(`/maintenance?search=${encodeURIComponent(title)}&sortBy=title&sortDir=asc`);
    await expect(page).toHaveURL(/sortBy=title/);
    await expect(page).toHaveURL(/sortDir=asc/);
    await expect(page.locator("main ul.list > li", { hasText: title })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/sortBy=title/);
    await expect(page).toHaveURL(/sortDir=asc/);
    await expect(page.locator("main ul.list > li", { hasText: title })).toBeVisible();
  });
});
