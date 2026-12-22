import { expect, test } from "@playwright/test";
import { createTenantAccount, uiLogin } from "./helpers";

const protectedRoutes = [
  "/",
  "/properties",
  "/tenants",
  "/units",
  "/leases",
  "/payments",
  "/maintenance",
  "/documents",
  "/invitations",
  "/tenant",
  "/admin/audit",
];

test.describe("Navigation and shell", () => {
  for (const route of protectedRoutes) {
    test(`${route} redirects unauthenticated users to login`, async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test("shows every section link after login", async ({ page }) => {
    await uiLogin(page);
    const sidebar = page.locator("aside");
    for (const label of [
      "Properties",
      "Tenants",
      "Units",
      "Leases",
      "Payments",
      "Maintenance",
      "Invitations",
      "Audit",
    ]) {
      await expect(sidebar.getByRole("link", { name: label, exact: true })).toBeVisible();
    }
  });

  test("marks the current sidebar route as active", async ({ page }) => {
    await uiLogin(page);
    await page.goto("/units");
    const link = page.getByRole("link", { name: "Units", exact: true });
    await expect(link).toHaveClass(/font-semibold/);
  });

  test("hides the sidebar on public auth pages", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("aside")).toHaveCount(0);
  });

  test("public /overview landing page renders and links to sign in", async ({ page }) => {
    await page.goto("/overview");
    await expect(
      page.getByRole("heading", { name: /Architectural clarity for modern rental portfolios/i }),
    ).toBeVisible();
    await page.getByRole("link", { name: /Sign In to Workspace/i }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("dashboard renders the welcome panel", async ({ page }) => {
    await uiLogin(page);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByText("Welcome! Use the sidebar to navigate.")).toBeVisible();
  });

  test("login page links to invitation acceptance", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("main").getByRole("link", { name: "Accept invitation" }).click();
    await expect(page.getByRole("heading", { name: "Invitation link" })).toBeVisible();
  });

  test("tenant accounts are confined to the tenant portal", async ({ page, request }) => {
    const account = await createTenantAccount(request);

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );
    await expect(page.locator("aside").getByRole("link", { name: "My portal" })).toBeVisible();

    await page.goto("/properties");
    await expect(page).toHaveURL(/\/tenant$/);
    await expect(page.getByRole("heading", { name: "My tenant portal" })).toBeVisible();

    await page.goto("/maintenance");
    await expect(page).toHaveURL(/\/tenant$/);
    await page.getByRole("button", { name: "New request" }).click();
    await expect(page.getByRole("button", { name: "Submit request" })).toBeVisible();
  });

  test("unknown route shows a 404 page when signed out", async ({ page }) => {
    await page.goto("/does-not-exist");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to sign in" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  test("unknown route shows a 404 page with dashboard link when signed in", async ({ page }) => {
    await uiLogin(page);
    await page.goto("/does-not-exist");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to the dashboard" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to the dashboard" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  test("documents link appears in the sidebar after login", async ({ page }) => {
    await uiLogin(page);
    await expect(
      page.locator("aside").getByRole("link", { name: "Documents", exact: true }),
    ).toBeVisible();
  });
});
