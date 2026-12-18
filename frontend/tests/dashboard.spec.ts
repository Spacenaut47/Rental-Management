import { expect, test, type Page } from "@playwright/test";
import { apiLogin, authHeaders, createProperty, uiLogin, unique } from "./helpers";

function dashboardTile(page: Page, label: string) {
  return page
    .getByRole("region", { name: "Workspace summary" })
    .locator("> div")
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
    await expect(
      page.getByRole("img", {
        name: "Bar chart of monthly rent collected versus expected rent for the last 6M",
      }),
    ).toBeVisible();

    const tab12M = page.getByRole("tab", { name: "12M" });
    await tab12M.click();
    await expect(tab12M).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByRole("img", {
        name: "Bar chart of monthly rent collected versus expected rent for the last 12M",
      }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Portfolio occupancy" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Action needed" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Upcoming timeline" })).toBeVisible();
  });

  test("requires authentication for the summary", async ({ request }) => {
    expect((await request.get("/api/dashboard/summary")).status()).toBe(401);
  });

  test("refreshes the Open maintenance tile after a UI create without a page reload", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);

    await uiLogin(page);
    const tile = dashboardTile(page, "Open maintenance");
    await expect(tile.locator("p").nth(1)).toHaveText(/^\d+$/);
    const initial = Number(await tile.locator("p").nth(1).innerText());

    await page
      .getByRole("navigation", { name: "Sidebar navigation" })
      .getByRole("link", { name: "Maintenance" })
      .click();
    const title = unique("Dashboard Leak");
    await page.getByRole("button", { name: "Add Request" }).click();
    await page.selectOption("#mnt-prop-select", String(property.id));
    await page.fill("#mnt-title", title);
    await page.fill("#mnt-desc", "Automated dashboard cache test");
    await page.getByRole("button", { name: "Create maintenance request" }).click();
    await expect(page.locator("main tbody tr", { hasText: title })).toBeVisible();

    // Client-side navigation: no page.reload(), the RTK Query cache must refresh.
    await page.getByRole("banner").getByRole("link", { name: "Dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    // Parallel shards can create requests too, so assert at least our +1.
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
    await expect(dashboardTile(page, "Active leases").locator("p").nth(1)).toHaveText(/^\d+$/);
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
    await expect(
      page.getByRole("img", {
        name: "Bar chart of monthly rent collected versus expected rent for the last 6M",
      }),
    ).toBeVisible();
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
      request.url().includes("/api/dashboard/analytics?days=180"),
    );
    await uiLogin(page);
    await initialRequest;

    const paymentsTile = dashboardTile(page, "Monthly collected");
    await expect(paymentsTile.locator("p").nth(1)).toHaveText(/^\$/);

    const tab12M = page.getByRole("tab", { name: "12M" });
    const yearRequest = page.waitForRequest((candidate) =>
      candidate.url().includes("/api/dashboard/analytics?days=365"),
    );
    await tab12M.click();
    await yearRequest;
    await expect(tab12M).toHaveAttribute("aria-selected", "true");

    const tab6M = page.getByRole("tab", { name: "6M" });
    await tab6M.click();
    await expect(tab6M).toHaveAttribute("aria-selected", "true");
  });
});
