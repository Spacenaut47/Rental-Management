import { expect, test } from "@playwright/test";
import { apiLogin, authHeaders, createProperty, uiLogin, unique } from "./helpers";

test.describe("CSV exports", () => {
  test("escapes commas and quotes and honors search filters", async ({ request }) => {
    const token = await apiLogin(request);
    const name = `${unique("Export")}, "quoted"`;
    await createProperty(request, token, name);

    const response = await request.get(
      `/api/exports/properties?search=${encodeURIComponent(name)}`,
      {
        headers: authHeaders(token),
      },
    );
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");

    const csv = await response.text();
    expect(csv.split("\n")[0]).toContain("Name");
    expect(csv).toContain('""quoted""');
    expect(csv).not.toContain("\nProperty #");
  });

  test("downloads the current list as CSV from the UI", async ({ page }) => {
    await uiLogin(page);
    await page.goto("/properties");

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export properties CSV" }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^properties-\d{8}\.csv$/);
  });

  test("requires authentication and rejects unknown entities", async ({ request }) => {
    expect((await request.get("/api/exports/properties")).status()).toBe(401);

    const token = await apiLogin(request);
    expect(
      (await request.get("/api/exports/unknown", { headers: authHeaders(token) })).status(),
    ).toBe(400);
  });
});
