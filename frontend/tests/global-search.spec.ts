import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createLease,
  createMaintenance,
  createProperty,
  createTenant,
  createUnit,
  openCommandPalette,
  uiLogin,
  unique,
} from "./helpers";

test.describe("Global search", () => {
  test("finds a property and opens its editor from the command palette", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const name = unique("SearchProperty");
    const property = await createProperty(request, token, name);

    await uiLogin(page);
    await openCommandPalette(page);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    await palette.getByRole("combobox", { name: "Search commands" }).fill(name);
    const option = palette.getByRole("option", { name: new RegExp(name) });
    await expect(option).toBeVisible();
    await option.click();

    await expect(page).toHaveURL(new RegExp(`/properties\\?edit=${property.id}$`));
    await expect(page.getByRole("dialog", { name: "Edit property" })).toBeVisible();
  });

  test("returns typed results from the API", async ({ request }) => {
    const token = await apiLogin(request);
    const name = unique("ApiSearch");
    await createProperty(request, token, name);

    const response = await request.get(`/api/search?query=${encodeURIComponent(name)}`, {
      headers: authHeaders(token),
    });
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityType: "Property",
          title: name,
          href: expect.stringMatching(/^\/properties\?edit=\d+$/),
        }),
      ]),
    );
  });

  test("requires authentication", async ({ request }) => {
    expect((await request.get("/api/search?query=test")).status()).toBe(401);
  });

  test("does not render results with an unsafe external href", async ({ page }) => {
    const evilTitle = `${unique("EvilLink")} https://evil.example/phish`;
    await page.route("**/api/search**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            entityType: "Property",
            id: 999999,
            title: evilTitle,
            subtitle: "Phishing result",
            href: "https://evil.example/phish",
          },
          {
            entityType: "Property",
            id: 999998,
            title: `${unique("SafeLink")} safe`,
            subtitle: "Safe result",
            href: "/properties?edit=1",
          },
        ]),
      }),
    );

    await uiLogin(page);
    await openCommandPalette(page);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    await palette.getByRole("combobox", { name: "Search commands" }).fill("EvilLink");
    // Wait for the debounced search to settle: the safe record renders,
    // proving the stub applied, while the unsafe title never appears.
    await expect(palette.getByRole("option", { name: /SafeLink/ })).toBeVisible();
    await expect(palette.getByRole("option", { name: /EvilLink/ })).toHaveCount(0);
    await expect(page.getByText(/evil\.example/)).toHaveCount(0);
  });

  test("opens editors from ?edit= deep links on list pages", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);
    const tenant = await createTenant(request, token);
    const lease = await createLease(request, token, unit.id, tenant.id);
    const maintenance = await createMaintenance(request, token, property.id, unit.id);

    await uiLogin(page);

    await page.goto(`/tenants?edit=${tenant.id}`);
    await expect(page.getByRole("dialog", { name: "Edit tenant" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`/units?edit=${unit.id}`);
    await expect(page.getByRole("dialog", { name: "Edit unit" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`/leases?edit=${lease.id}`);
    await expect(page.getByRole("dialog", { name: "Edit lease" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`/maintenance?edit=${maintenance.id}`);
    await expect(page.getByRole("dialog", { name: "Edit maintenance request" })).toBeVisible();
  });
});
