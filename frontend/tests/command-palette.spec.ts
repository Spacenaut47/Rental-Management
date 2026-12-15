import { expect, test } from "@playwright/test";
import { createTenantAccount, openCommandPalette, uiLogin } from "./helpers";

test.describe("Command palette", () => {
  test("navigates to Audit and closes with Escape", async ({ page }) => {
    await uiLogin(page);
    await openCommandPalette(page);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    await palette.getByRole("combobox", { name: "Search commands" }).fill("audit");
    const auditOption = palette.getByRole("option", { name: /Audit/ });
    await expect(auditOption).toBeVisible();
    // The filter is applied via a deferred value; only press Enter once Audit
    // is the active option, otherwise Enter would select the first command.
    await expect(auditOption).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/admin\/audit$/);
    await expect(page.getByRole("heading", { name: "Admin • Audit" })).toBeVisible();

    await openCommandPalette(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
  });

  test("does not offer Audit to a tenant account", async ({ page, request }) => {
    const account = await createTenantAccount(request);

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );
    await openCommandPalette(page);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    await palette.getByRole("combobox", { name: "Search commands" }).fill("audit");
    await expect(palette.getByRole("option", { name: /Audit/ })).toHaveCount(0);
  });

  test("moves the active option with ArrowDown and ArrowUp without wrapping", async ({ page }) => {
    await uiLogin(page);
    await openCommandPalette(page);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    const selected = (name: RegExp) =>
      expect(palette.getByRole("option", { name })).toHaveAttribute("aria-selected", "true");

    await selected(/^Dashboard/);
    await page.keyboard.press("ArrowDown");
    await selected(/^Properties/);
    await page.keyboard.press("ArrowDown");
    await selected(/^Tenants/);
    await page.keyboard.press("ArrowUp");
    await selected(/^Properties/);
    await page.keyboard.press("ArrowUp");
    await selected(/^Dashboard/);

    // ArrowUp at the first option stays put instead of wrapping around.
    await page.keyboard.press("ArrowUp");
    await selected(/^Dashboard/);
  });

  test("shows the empty state when nothing matches the query", async ({ page }) => {
    await uiLogin(page);
    await openCommandPalette(page);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    await palette.getByRole("combobox", { name: "Search commands" }).fill("zzzznope-nothing");
    await expect(palette.getByText("No sections or records found.")).toBeVisible();
    await expect(palette.getByRole("option")).toHaveCount(0);
  });
});
