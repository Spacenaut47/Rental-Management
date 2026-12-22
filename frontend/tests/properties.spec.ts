import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  confirmDelete,
  createProperty,
  createTenantAccount,
  uiLogin,
  unique,
} from "./helpers";

test.describe("Properties", () => {
  test("creates and lists a property in the UI", async ({ page }) => {
    const name = unique("UI Property");
    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: "Add Property" }).click();
    await page.fill("#prop-name", name);
    await page.fill("#prop-addr1", "12 Main Street");
    await page.fill("#prop-city", "Chicago");
    await page.fill("#prop-state", "IL");
    await page.fill("#prop-zip", "60601");
    await page.fill("#prop-country", "USA");
    await page.getByRole("button", { name: "Create Property" }).click();
    await expect(page.locator("main tbody tr", { hasText: name })).toBeVisible();
  });

  test("enforces required fields in the create form", async ({ page }) => {
    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: "Add Property" }).click();
    await page.fill("#prop-name", "Incomplete");
    await page.getByRole("button", { name: "Create Property" }).click();
    expect(
      await page
        .locator("#prop-city")
        .evaluate((el) => (el as HTMLInputElement).validity.valueMissing),
    ).toBe(true);
  });

  test("keeps the create form open and shows a server error when saving fails", async ({
    page,
  }) => {
    await page.route("**/api/properties", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }

      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ message: "Property name already exists." }),
      });
    });

    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: "Add Property" }).click();
    await page.fill("#prop-name", unique("Duplicate Property"));
    await page.fill("#prop-addr1", "3 Main Street");
    await page.fill("#prop-city", "Chicago");
    await page.fill("#prop-state", "IL");
    await page.fill("#prop-zip", "60601");
    await page.fill("#prop-country", "USA");
    await page.getByRole("button", { name: "Create Property" }).click();

    await expect(page.getByRole("alert")).toContainText("Property name already exists.");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("creates a property with address line 2 and shows it in the list", async ({ page }) => {
    const name = unique("Suite Property");
    const suite = unique("Suite");
    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: "Add Property" }).click();
    await page.fill("#prop-name", name);
    await page.fill("#prop-addr1", "12 Main Street");
    await page.fill("#prop-addr2", suite);
    await page.fill("#prop-city", "Chicago");
    await page.fill("#prop-state", "IL");
    await page.fill("#prop-zip", "60601");
    await page.fill("#prop-country", "USA");
    await page.getByRole("button", { name: "Create Property" }).click();

    const row = page.locator("main tbody tr", { hasText: name });
    await expect(row).toBeVisible();
    await expect(row).toContainText(suite);

    // Reopening the editor pre-populates address line 2 instead of wiping it.
    await page.getByRole("button", { name: `Edit property ${name}` }).click();
    await expect(page.locator("#prop-addr2")).toHaveValue(suite);
    const updatedSuite = unique("UpdatedSuite");
    await page.fill("#prop-addr2", updatedSuite);
    await page.getByRole("button", { name: "Save Property" }).click();

    const updatedRow = page.locator("main tbody tr", { hasText: name });
    await expect(updatedRow).toBeVisible();
    await expect(updatedRow).toContainText(updatedSuite);
  });

  test("keeps a property when its delete is cancelled", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: `Delete property ${property.name}` }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();

    await expect(page.locator("main tbody tr", { hasText: property.name })).toBeVisible();
    const detail = await request.get(`/api/properties/${property.id}`, {
      headers: authHeaders(token),
    });
    expect(detail.status()).toBe(200);
  });

  test("deletes a property from the UI after confirmation", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: `Delete property ${property.name}` }).click();
    await confirmDelete(page);
    await expect(page.locator("main tbody tr", { hasText: property.name })).toHaveCount(0);
  });

  test("lists and fetches a property through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);

    const list = await request.get("/api/properties", { headers: authHeaders(token) });
    expect(list.status()).toBe(200);
    const body = await list.json();
    expect(body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: property.id })]),
    );

    const detail = await request.get(`/api/properties/${property.id}`, {
      headers: authHeaders(token),
    });
    expect(detail.status()).toBe(200);
    expect((await detail.json()).name).toBe(property.name);
  });

  test("updates a property through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const renamed = `${property.name}-updated`;
    const response = await request.put(`/api/properties/${property.id}`, {
      headers: authHeaders(token),
      data: {
        name: renamed,
        addressLine1: "99 Updated Road",
        city: "Boston",
        state: "MA",
        zip: "02101",
        country: "USA",
      },
    });
    expect(response.status(), await response.text()).toBe(200);
    expect((await response.json()).name).toBe(renamed);
  });

  test("deletes a property through the API", async ({ request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    expect(
      (
        await request.delete(`/api/properties/${property.id}`, { headers: authHeaders(token) })
      ).status(),
    ).toBe(204);
    expect(
      (
        await request.get(`/api/properties/${property.id}`, { headers: authHeaders(token) })
      ).status(),
    ).toBe(404);
  });

  test("rejects invalid property payloads with 400", async ({ request }) => {
    const token = await apiLogin(request);
    const response = await request.post("/api/properties", {
      headers: authHeaders(token),
      data: { name: "", addressLine1: "", city: "", state: "", zip: "", country: "" },
    });
    expect(response.status()).toBe(400);
  });

  test("requires authentication and manager role", async ({ request }) => {
    expect((await request.get("/api/properties")).status()).toBe(401);

    const account = await createTenantAccount(request);
    const headers = authHeaders(account.token);
    expect((await request.get("/api/properties", { headers })).status()).toBe(403);
    expect((await request.post("/api/properties", { headers, data: {} })).status()).toBe(403);
  });

  test("navigates to property 360 detail hub from list row and opens quick actions", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);

    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("searchbox", { name: "Search" }).fill(property.name);
    await expect(page).toHaveURL(/search=/);

    await page
      .locator("main tbody tr", { hasText: property.name })
      .getByRole("link")
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`/properties/${property.id}$`));
    await expect(page.getByRole("heading", { name: property.name })).toBeVisible();

    await page.getByRole("button", { name: "Add Unit" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });
});
