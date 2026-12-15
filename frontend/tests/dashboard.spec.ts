import { expect, test, type Page } from "@playwright/test";
import { apiLogin, authHeaders, uiLogin, unique } from "./helpers";

function dashboardTile(page: Page, label: string) {
  return page
    .getByRole("region", { name: "Workspace summary" })
    .locator("div.panel")
    .filter({ hasText: label });
}

test.describe("Dashboard", () => {
  test("serves numeric summary counts to an admin", async ({ request }) => {
    const token = await apiLogin(request);
    const response = await request.get("/api/dashboard/summary", { headers: authHeaders(token) });
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body).toEqual(
      expect.objectContaining({
        properties: expect.any(Number),
        tenants: expect.any(Number),
        units: expect.any(Number),
        occupiedUnits: expect.any(Number),
        activeLeases: expect.any(Number),
        openMaintenance: expect.any(Number),
        totalPayments: expect.any(Number),
        monthlyRent: expect.any(Number),
      }),
    );
  });

  test("serves analytics with a revenue trend and maintenance breakdown", async ({ request }) => {
    const token = await apiLogin(request);
    const response = await request.get("/api/dashboard/analytics?days=30", {
      headers: authHeaders(token),
    });
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body.days).toBe(30);
    expect(body.collected).toEqual(expect.any(Number));
    expect(body.previousCollected).toEqual(expect.any(Number));
    expect(body.changePercent).toEqual(expect.any(Number));
    expect(body.occupancyRate).toEqual(expect.any(Number));
    expect(body.leasesExpiringSoon).toEqual(expect.any(Number));
    expect(Array.isArray(body.revenueTrend)).toBe(true);
    expect(body.revenueTrend).toHaveLength(30);
    expect(Array.isArray(body.maintenanceByStatus)).toBe(true);
  });

  test("rejects unsupported analytics periods", async ({ request }) => {
    const token = await apiLogin(request);
    expect(
      (
        await request.get("/api/dashboard/analytics?days=12", { headers: authHeaders(token) })
      ).status(),
    ).toBe(400);
  });

  test("renders the analytics panel and supports period changes", async ({ page }) => {
    await uiLogin(page);
    await expect(page.getByRole("region", { name: "Revenue analytics" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Daily rent collected" })).toBeVisible();

    await page.getByLabel("Analytics period").selectOption("90");
    await expect(page.getByLabel("Analytics period")).toHaveValue("90");
    await expect(page.getByRole("region", { name: "Maintenance status" })).toBeVisible();
  });

  test("requires authentication for the summary", async ({ request }) => {
    expect((await request.get("/api/dashboard/summary")).status()).toBe(401);
  });

  test("refreshes the Properties tile after a UI create without a page reload", async ({
    page,
  }) => {
    await uiLogin(page);
    const tile = dashboardTile(page, "Properties");
    await expect(tile.locator("p").nth(1)).toHaveText(/^\d+$/);
    const initial = Number(await tile.locator("p").nth(1).innerText());

    await page
      .getByRole("navigation", { name: "Sidebar navigation" })
      .getByRole("link", { name: "Properties" })
      .click();
    const name = unique("Dashboard Property");
    await page.getByRole("button", { name: "Add Property" }).click();
    await page.fill("#prop-name", name);
    await page.fill("#prop-addr1", "7 Cache Lane");
    await page.fill("#prop-city", "Springfield");
    await page.fill("#prop-state", "IL");
    await page.fill("#prop-zip", "62701");
    await page.fill("#prop-country", "USA");
    await page.getByRole("button", { name: "Create Property" }).click();
    await expect(page.locator("main ul.list > li", { hasText: name })).toBeVisible();

    // Client-side navigation: no page.reload(), the RTK Query cache must refresh.
    await page.getByRole("link", { name: "RentalManager" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    // Parallel shards can create properties too, so assert at least our +1.
    await expect
      .poll(async () => Number(await tile.locator("p").nth(1).innerText()))
      .toBeGreaterThanOrEqual(initial + 1);
  });

  test("shows the summary error state and recovers through retry", async ({ page }) => {
    await page.route("**/api/dashboard/summary", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Simulated summary failure." }),
      }),
    );
    await uiLogin(page);

    await expect(page.getByText("The workspace summary could not be loaded.")).toBeVisible();
    await expect(page.getByText("Unavailable").first()).toBeVisible();

    await page.unroute("**/api/dashboard/summary");
    await page.getByRole("button", { name: "Retry loading summary" }).click();
    await expect(page.getByText("The workspace summary could not be loaded.")).toHaveCount(0);
    await expect(dashboardTile(page, "Properties").locator("p").nth(1)).toHaveText(/^\d+$/);
  });

  test("shows the analytics error state and recovers through retry", async ({ page }) => {
    await page.route("**/api/dashboard/analytics**", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Simulated analytics failure." }),
      }),
    );
    await uiLogin(page);

    await expect(page.getByText("Revenue analytics could not be loaded.").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry revenue analytics" })).toBeVisible();

    await page.unroute("**/api/dashboard/analytics**");
    await page.getByRole("button", { name: "Retry revenue analytics" }).click();
    await expect(page.getByRole("img", { name: "Daily rent collected" })).toBeVisible();
  });

  test("renders the empty revenue state when the trend is empty", async ({ page }) => {
    await page.route("**/api/dashboard/analytics**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          days: 30,
          collected: 0,
          previousCollected: 0,
          changePercent: 0,
          occupancyRate: 0,
          leasesExpiringSoon: 0,
          revenueTrend: [],
          maintenanceByStatus: [],
        }),
      }),
    );
    await uiLogin(page);

    await expect(page.getByText("No revenue data for this period.")).toBeVisible();
  });

  test("formats the payments tile and requests each analytics period", async ({ page }) => {
    const initialRequest = page.waitForRequest((request) =>
      request.url().includes("/api/dashboard/analytics?days=30"),
    );
    await uiLogin(page);
    await initialRequest;

    const paymentsTile = dashboardTile(page, "Payments received");
    await expect(paymentsTile.locator("p").nth(1)).toHaveText(/^\$/);

    for (const days of ["7", "90", "180"]) {
      const request = page.waitForRequest((candidate) =>
        candidate.url().includes(`/api/dashboard/analytics?days=${days}`),
      );
      await page.getByLabel("Analytics period").selectOption(days);
      await request;
      await expect(page.getByLabel("Analytics period")).toHaveValue(days);
    }
  });
});
