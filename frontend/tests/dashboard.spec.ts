import { expect, test } from "@playwright/test";
import { apiLogin, authHeaders, uiLogin } from "./helpers";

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
});
