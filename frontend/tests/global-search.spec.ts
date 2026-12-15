import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createProperty,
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
});
