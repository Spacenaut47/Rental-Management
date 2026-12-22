import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  confirmDelete,
  createLease,
  createProperty,
  createTenant,
  createUnit,
  selectFilter,
  uiLogin,
  unique,
} from "./helpers";

const futureStart = () => new Date(Date.now() + 2 * 86_400_000).toISOString();
const futureEnd = () => new Date(Date.now() + 40 * 86_400_000).toISOString();

test.describe("Units and leases", () => {
  test("creates a unit from the UI and shows it in the list", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const number = unique("101");

    await uiLogin(page);
    await page.goto("/units");
    await page.getByRole("button", { name: "Add Unit" }).click();
    await page.selectOption("#unit-prop-select", String(property.id));
    await page.fill("#unit-number", number);
    await page.fill("#unit-bedrooms", "3");
    await page.fill("#unit-bathrooms", "2");
    await page.fill("#unit-rent", "1500");
    await page.fill("#unit-size", "900");
    await page.getByRole("button", { name: "Create Unit" }).click();
    await expect(
      page.locator("main tbody tr", { hasText: `Unit #` }).filter({ hasText: number }),
    ).toBeVisible();
  });

  test("filters units by property in the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);

    await uiLogin(page);
    await page.goto("/units");
    await selectFilter(page, "Property", `#${property.id} — ${property.name}`);
    await expect(page.locator("main tbody tr", { hasText: unit.unitNumber })).toBeVisible();
  });

  test("deletes a unit from the UI after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);

    await uiLogin(page);
    await page.goto("/units");
    await page.getByRole("button", { name: `Delete unit ${unit.unitNumber}` }).click();
    await confirmDelete(page);
    await expect(page.locator("main tbody tr", { hasText: unit.unitNumber })).toHaveCount(0);
  });

  test("edits a unit from the UI and shows the updated value", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const updatedNumber = unique("UpdatedUnit");

    await uiLogin(page);
    await page.goto("/units");
    await page.getByRole("button", { name: `Edit unit ${unit.unitNumber}` }).click();
    await page.locator("#unit-number").fill(updatedNumber);
    await page.getByRole("button", { name: "Save Unit" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("main tbody tr", { hasText: updatedNumber })).toBeVisible();
  });

  test("creates a lease from the UI and lists it", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);

    await uiLogin(page);
    await page.goto("/leases");
    await page.getByRole("button", { name: "Add Lease" }).click();
    await page.selectOption("#lease-unit-select", String(unit.id));
    await page.selectOption("#lease-tenant-select", String(tenant.id));
    await page.fill("#lease-start", futureStart().slice(0, 10));
    await page.fill("#lease-end", futureEnd().slice(0, 10));
    await page.getByRole("button", { name: "Create Lease" }).click();
    await expect(page.locator("main tbody tr", { hasText: `Unit #${unit.id}` })).toBeVisible();
  });

  test("deletes a lease from the UI after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);

    await uiLogin(page);
    await page.goto("/leases");
    const row = page.locator("main tbody tr", { hasText: `Unit #${unit.id}` });
    await row.getByRole("button", { name: `Delete lease ${lease.id}` }).click();
    await confirmDelete(page);
    await expect(row).toHaveCount(0);
  });

  test("filters leases by unit and active status through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);

    const response = await request.get(`/api/leases?unitId=${unit.id}&active=true`, {
      headers: authHeaders(token),
    });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: lease.id })]));
  });

  test("updates and deletes a lease through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);

    const update = await request.put(`/api/leases/${lease.id}`, {
      headers: authHeaders(token),
      data: {
        unitId: unit.id,
        tenantId: tenant.id,
        startDateUtc: futureStart(),
        endDateUtc: futureEnd(),
        monthlyRent: 2222,
        securityDeposit: 700,
      },
    });
    expect(update.status(), await update.text()).toBe(200);
    expect((await update.json()).monthlyRent).toBe(2222);

    expect(
      (await request.delete(`/api/leases/${lease.id}`, { headers: authHeaders(token) })).status(),
    ).toBe(204);
    expect(
      (await request.get(`/api/leases/${lease.id}`, { headers: authHeaders(token) })).status(),
    ).toBe(404);
  });

  test("rejects overlapping active leases", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    await createLease(request, token, unit.id, tenant.id);

    const overlap = await request.post("/api/leases", {
      headers: authHeaders(token),
      data: {
        unitId: unit.id,
        tenantId: tenant.id,
        startDateUtc: futureStart(),
        endDateUtc: futureEnd(),
        monthlyRent: 1000,
        securityDeposit: 0,
      },
    });
    expect(overlap.status()).toBe(409);
    expect((await overlap.json()).detail).toContain("overlapping");
  });

  test("shows the overlap conflict in the lease form", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    await createLease(request, token, unit.id, tenant.id);

    await uiLogin(page);
    await page.goto("/leases");
    await page.getByRole("button", { name: "Add Lease" }).click();
    await page.selectOption("#lease-unit-select", String(unit.id));
    await page.selectOption("#lease-tenant-select", String(tenant.id));
    await page.locator("#lease-start").fill(futureStart().slice(0, 10));
    await page.locator("#lease-end").fill(futureEnd().slice(0, 10));
    await page.getByRole("button", { name: "Create Lease" }).click();

    await expect(page.getByRole("alert")).toContainText("overlapping");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("rejects invalid lease references and date order", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);

    const missingUnit = await request.post("/api/leases", {
      headers: authHeaders(token),
      data: {
        unitId: 999999,
        tenantId: tenant.id,
        startDateUtc: futureStart(),
        endDateUtc: futureEnd(),
        monthlyRent: 1,
        securityDeposit: 0,
      },
    });
    expect(missingUnit.status()).toBe(400);
    expect((await missingUnit.json()).detail).toBe("Unit does not exist.");

    const badDates = await request.post("/api/leases", {
      headers: authHeaders(token),
      data: {
        unitId: unit.id,
        tenantId: tenant.id,
        startDateUtc: futureEnd(),
        endDateUtc: futureStart(),
        monthlyRent: 1,
        securityDeposit: 0,
      },
    });
    expect(badDates.status()).toBe(400);
  });

  test("performs unit CRUD through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);

    const detail = await request.get(`/api/units/${unit.id}`, { headers: authHeaders(token) });
    expect(detail.status()).toBe(200);
    expect((await detail.json()).unitNumber).toBe(unit.unitNumber);

    const update = await request.put(`/api/units/${unit.id}`, {
      headers: authHeaders(token),
      data: {
        propertyId: property.id,
        unitNumber: `${unit.unitNumber}-renamed`,
        bedrooms: 4,
        bathrooms: 3,
        rent: 2000,
        sizeSqFt: 1200,
        isOccupied: false,
      },
    });
    expect(update.status(), await update.text()).toBe(200);
    expect((await update.json()).bedrooms).toBe(4);

    expect(
      (await request.delete(`/api/units/${unit.id}`, { headers: authHeaders(token) })).status(),
    ).toBe(204);
    expect(
      (await request.get(`/api/units/${unit.id}`, { headers: authHeaders(token) })).status(),
    ).toBe(404);
  });

  test("treats expired leases as inactive regardless of the stored flag", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id, {
      startDateUtc: new Date(Date.now() - 30 * 86_400_000).toISOString(),
      endDateUtc: new Date(Date.now() - 86_400_000).toISOString(),
    });

    const active = await request.get(`/api/leases?unitId=${unit.id}&active=true`, {
      headers: authHeaders(token),
    });
    const activeBody = await active.json();
    expect(activeBody.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: lease.id })]),
    );

    const inactive = await request.get(`/api/leases?unitId=${unit.id}&active=false`, {
      headers: authHeaders(token),
    });
    const inactiveBody = await inactive.json();
    expect(inactiveBody.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: lease.id })]),
    );
  });

  test("rejects a duplicate unit with 409 in the API and the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unitNumber = unique("DupUnit");
    await createUnit(request, token, property.id, unitNumber);

    const duplicate = await request.post("/api/units", {
      headers: authHeaders(token),
      data: {
        propertyId: property.id,
        unitNumber,
        bedrooms: 2,
        bathrooms: 1,
        rent: 1250,
        sizeSqFt: 800,
        isOccupied: false,
      },
    });
    expect(duplicate.status()).toBe(409);
    expect((await duplicate.json()).detail).toContain("already exists");

    await uiLogin(page);
    await page.goto("/units");
    await page.getByRole("button", { name: "Add Unit" }).click();
    await page.selectOption("#unit-prop-select", String(property.id));
    await page.fill("#unit-number", unitNumber);
    await page.fill("#unit-bedrooms", "2");
    await page.fill("#unit-bathrooms", "1");
    await page.fill("#unit-rent", "1300");
    await page.fill("#unit-size", "850");
    await page.getByRole("button", { name: "Create Unit" }).click();

    await expect(page.getByRole("alert")).toContainText("already exists");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("edits lease dates with the date inputs", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);
    const newStart = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const newEnd = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);

    await uiLogin(page);
    await page.goto("/leases");
    await page.getByRole("button", { name: `Edit lease ${lease.id}` }).click();
    await page.fill("#lease-start", newStart);
    await page.fill("#lease-end", newEnd);
    await page.getByRole("button", { name: "Save Lease" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    const detail = await request.get(`/api/leases/${lease.id}`, {
      headers: authHeaders(token),
    });
    expect(detail.status(), await detail.text()).toBe(200);
    const body = await detail.json();
    expect(body.startDateUtc.slice(0, 10)).toBe(newStart);
    expect(body.endDateUtc.slice(0, 10)).toBe(newEnd);
  });

  test("filters lease rows by active status in the UI", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const tenant = await createTenant(request, token);
    const activeUnit = await createUnit(request, token, property.id);
    const inactiveUnit = await createUnit(request, token, property.id);
    await createLease(request, token, activeUnit.id, tenant.id);
    const inactiveLease = await createLease(request, token, inactiveUnit.id, tenant.id);

    const toggle = await request.post(`/api/leases/${inactiveLease.id}/toggle-active`, {
      headers: authHeaders(token),
    });
    expect(toggle.status(), await toggle.text()).toBe(200);

    await uiLogin(page);
    await page.goto("/leases");
    await selectFilter(page, "Status", "Active");

    await expect(
      page.locator("main tbody tr", { hasText: `Unit #${activeUnit.id}` }),
    ).toBeVisible();
    await expect(
      page.locator("main tbody tr", { hasText: `Unit #${inactiveUnit.id}` }),
    ).toHaveCount(0);

    await selectFilter(page, "Status", "Inactive");

    await expect(
      page.locator("main tbody tr", { hasText: `Unit #${inactiveUnit.id}` }),
    ).toBeVisible();
    await expect(page.locator("main tbody tr", { hasText: `Unit #${activeUnit.id}` })).toHaveCount(
      0,
    );
  });

  test("requires staff access for units and leases", async ({ request }) => {
    expect((await request.get("/api/units")).status()).toBe(401);
    expect((await request.get("/api/leases")).status()).toBe(401);
  });

  test("switches between table and availability grid views and filters by property", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const vacantUnit = await createUnit(request, token, property.id, unique("Vacant"));

    await uiLogin(page);
    await page.goto("/units");

    await page.getByRole("radio", { name: "Grid" }).click();
    expect(await page.evaluate(() => window.localStorage.getItem("rm_units_view"))).toBe("grid");

    await selectFilter(page, "Property", `#${property.id} — ${property.name}`);
    const grid = page.locator('[aria-label="Unit availability grid"]');
    await expect(grid).toBeVisible();
    await expect(grid.getByText(vacantUnit.unitNumber)).toBeVisible();
    await expect(grid.getByText("Vacant").first()).toBeVisible();

    await page.getByRole("radio", { name: "Table" }).click();
    expect(await page.evaluate(() => window.localStorage.getItem("rm_units_view"))).toBe("table");
    await expect(page.locator("main tbody tr", { hasText: vacantUnit.unitNumber })).toBeVisible();
  });

  test("opens lease renewal drawer, verifies details, and closes cleanly", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);

    await uiLogin(page);
    await page.goto("/leases");
    await page.getByRole("searchbox", { name: "Search" }).fill(unit.unitNumber);
    await expect(page).toHaveURL(/search=/);

    const row = page.locator("main tbody tr", { hasText: `Unit #${unit.id}` }).first();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: `Renew lease ${lease.id}` }).click();

    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(/Renew/i);

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
  });
});
