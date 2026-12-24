import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  apiLogin,
  createLease,
  createMaintenance,
  createPayment,
  createProperty,
  createTenant,
  createTenantAccount,
  createTenantInvitation,
  createUnit,
  expectRow,
  openCommandPalette,
  uiLogin,
  unique,
} from "./helpers";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const seriousImpacts = ["serious", "critical"];

async function expectNoSeriousViolations(page: Page, pageName: string) {
  // Entrance animations (opacity fades) would dilute measured contrast if
  // axe runs mid-fade. Emulating reduced motion settles every animation to
  // its final state first, matching what reduced-motion users experience.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
  const blocking = results.violations.filter((violation) =>
    seriousImpacts.includes(violation.impact ?? ""),
  );
  const advisory = results.violations.filter(
    (violation) => !seriousImpacts.includes(violation.impact ?? ""),
  );

  if (advisory.length > 0) {
    console.info(
      `${pageName} non-blocking axe findings:`,
      advisory.map((violation) => `${violation.id} (${violation.impact ?? "unknown"})`).join(", "),
    );
  }

  const violations = blocking.map((violation) => ({
    rule: violation.id,
    impact: violation.impact,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      summary: node.failureSummary,
      html: node.html,
      checks: node.any.map((check) => check.data),
    })),
  }));

  if (violations.length > 0) {
    console.error(
      `${pageName} serious/critical axe violations:`,
      JSON.stringify(violations, null, 2),
    );
  }

  expect(violations).toEqual([]);
}

async function leaseFixture(request: APIRequestContext, token: string) {
  const property = await createProperty(request, token);
  const unit = await createUnit(request, token, property.id);
  const tenant = await createTenant(request, token);
  const lease = await createLease(request, token, unit.id, tenant.id);
  return { property, unit, tenant, lease };
}

test.describe("Accessibility", () => {
  test("login page has no serious or critical WCAG violations", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();

    await expectNoSeriousViolations(page, "Login page");
  });

  test("dashboard has no serious or critical WCAG violations", async ({ page }) => {
    await uiLogin(page);
    await expect(page.getByText("Welcome! Use the sidebar to navigate.")).toBeVisible();

    await expectNoSeriousViolations(page, "Dashboard");
  });

  test("properties page has no serious or critical WCAG violations", async ({ page }) => {
    await uiLogin(page);
    await page.goto("/properties");
    await expect(page.getByRole("heading", { name: "Properties", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add Property" })).toBeVisible();

    await expectNoSeriousViolations(page, "Properties page");
  });

  test("tenants page and create dialog have no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const tenant = await createTenant(request, token);

    await uiLogin(page);
    await page.goto("/tenants");
    await expect(page.getByRole("heading", { name: "Tenants", exact: true })).toBeVisible();
    await expectRow(page, tenant.email);
    await expectNoSeriousViolations(page, "Tenants page");

    await page.getByRole("button", { name: "Add Tenant" }).click();
    const dialog = page.getByRole("dialog", { name: "Create tenant" });
    await expect(dialog).toBeVisible();
    await expect(page.getByLabel("First Name")).toBeFocused();
    await expectNoSeriousViolations(page, "Create tenant dialog");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("units page has no serious or critical WCAG violations", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const unit = await createUnit(request, token, property.id);

    await uiLogin(page);
    await page.goto("/units");
    await expect(page.getByRole("heading", { name: "Units", exact: true })).toBeVisible();
    await expectRow(page, unit.unitNumber);
    await expectNoSeriousViolations(page, "Units page");
  });

  test("leases page and invalid create form have no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const { unit, tenant, lease } = await leaseFixture(request, token);

    await uiLogin(page);
    await page.goto("/leases");
    await expect(page.getByRole("heading", { name: "Leases", exact: true })).toBeVisible();
    await expectRow(page, `Lease #${lease.id}`);
    await expectNoSeriousViolations(page, "Leases page");

    await page.getByRole("button", { name: "Add Lease" }).click();
    const dialog = page.getByRole("dialog", { name: "Create lease" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(`#lease-unit-select option[value="${unit.id}"]`)).toHaveCount(1);
    await dialog.locator("#lease-unit-select").selectOption(String(unit.id));
    await expect(dialog.locator(`#lease-tenant-select option[value="${tenant.id}"]`)).toHaveCount(
      1,
    );
    await dialog.locator("#lease-tenant-select").selectOption(String(tenant.id));
    await dialog
      .locator("#lease-start")
      .fill(new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10));
    await dialog
      .locator("#lease-end")
      .fill(new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10));
    await dialog.getByRole("button", { name: "Create Lease" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Start must be before End.");
    await expectNoSeriousViolations(page, "Create lease dialog with a validation error");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("payments page has no serious or critical WCAG violations", async ({ page, request }) => {
    const token = await apiLogin(request);
    const { lease } = await leaseFixture(request, token);
    const payment = await createPayment(request, token, lease.id);

    await uiLogin(page);
    await page.goto("/payments");
    await expect(page.getByRole("heading", { name: "Payments", exact: true })).toBeVisible();
    await expect(page.locator(`#payments-lease-switcher option[value="${lease.id}"]`)).toHaveCount(
      1,
    );
    await page.selectOption("#payments-lease-switcher", String(lease.id));
    await expect(page.getByText(`Payments for Lease #${lease.id}`)).toBeVisible();
    await expectRow(page, payment.reference);
    await expectNoSeriousViolations(page, "Payments page for a filtered lease");
  });

  test("maintenance page has no serious or critical WCAG violations", async ({ page, request }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    const title = unique("Leak");
    await createMaintenance(request, token, property.id, undefined, title);

    await uiLogin(page);
    await page.goto("/maintenance");
    await expect(page.getByRole("heading", { name: "Maintenance", exact: true })).toBeVisible();
    await expectRow(page, title);
    await expectNoSeriousViolations(page, "Maintenance page");
  });

  test("invitations page has no serious or critical WCAG violations", async ({ page, request }) => {
    const context = await createTenantInvitation(request);

    await uiLogin(page);
    await page.goto("/invitations");
    await expect(page.getByRole("heading", { name: "Tenant invitations" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Invitation history" })).toBeVisible();
    await expect(page.getByRole("cell", { name: context.tenant.email, exact: true })).toBeVisible();
    await expectNoSeriousViolations(page, "Invitations page");
  });

  test("audit page and empty filtered state have no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);
    await createMaintenance(request, token, property.id);

    await uiLogin(page);
    await page.goto("/admin/audit");
    await expect(page.getByRole("heading", { name: "Admin • Audit" })).toBeVisible();
    await expect(page.getByText(/^Total: \d+$/)).toBeVisible();
    await expect(page.locator("ul.list > li").first()).toBeVisible();
    await expectNoSeriousViolations(page, "Audit page");

    await page.getByRole("button", { name: "Filter audit entries" }).click();
    const dialog = page.getByRole("dialog", { name: "Filter audit entries" });
    await expect(dialog).toBeVisible();
    await page.fill("#audit-entity", "NoSuchEntity");
    await page.getByRole("button", { name: "Apply audit filter" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("No audit entries.")).toBeVisible();
    await expectNoSeriousViolations(page, "Audit page with no matching entries");
  });

  test("tenant portal with a linked lease has no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const adminToken = await apiLogin(request);
    const property = await createProperty(request, adminToken);
    const unit = await createUnit(request, adminToken, property.id);
    const account = await createTenantAccount(request);
    const lease = await createLease(request, adminToken, unit.id, account.tenant.id);
    const payment = await createPayment(request, adminToken, lease.id);

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: new RegExp(`${property.name}.*${unit.unitNumber}`),
      }),
    ).toBeVisible();
    await expect(page.getByText("Calculated as of")).toBeVisible();
    await expect(page.getByText(payment.reference)).toBeVisible();
    await expectNoSeriousViolations(page, "Tenant portal with a linked lease");
  });

  test("tenant portal empty state has no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const account = await createTenantAccount(request);

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );
    await expect(page.getByText("No lease is currently linked to your account.")).toBeVisible();
    await expect(page.getByText("You have no maintenance requests yet.")).toBeVisible();
    await expectNoSeriousViolations(page, "Tenant portal with no linked lease");
  });

  test("filtered command palette and keyboard navigation are accessible", async ({ page }) => {
    await uiLogin(page);
    await openCommandPalette(page);

    const search = page.getByRole("combobox", { name: "Search commands" });
    await expect(search).toBeFocused();
    await search.fill("audit");
    await expect(page.getByRole("option", { name: /Audit/ })).toBeVisible();
    await expectNoSeriousViolations(page, "Command palette with filtered results");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);

    await openCommandPalette(page);
    await expect(search).toBeFocused();
    await expect(page.getByRole("option", { name: /^Dashboard/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("option", { name: /^Properties/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/properties$/);
    await expect(page.getByRole("heading", { name: "Properties", exact: true })).toBeVisible();
  });

  test("forgot password page has no serious or critical WCAG violations", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    await expect(page.getByLabel("Username or email")).toBeVisible();
    await expectNoSeriousViolations(page, "Forgot password page");

    await page.getByLabel("Username or email").fill("nobody@test.local");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(
      page.getByText(/If an account matches, a password reset link has been sent/),
    ).toBeVisible();
    await expectNoSeriousViolations(page, "Forgot password confirmation");
  });

  test("reset password states have no serious or critical WCAG violations", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByText("This reset link is missing a token.")).toBeVisible();
    await expectNoSeriousViolations(page, "Reset password missing-token state");

    await page.goto("/reset-password?token=test-token");
    await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
    await page.getByLabel("New password", { exact: true }).fill("short");
    await expect(page.getByText("Password must be at least 8 characters.")).toBeVisible();
    await expectNoSeriousViolations(page, "Reset password form with validation issues");
  });

  test("unavailable invitation state has no serious or critical WCAG violations", async ({
    page,
  }) => {
    await page.goto("/accept-invitation?token=bogus-token");
    await expect(page.getByRole("heading", { name: "Invitation unavailable" })).toBeVisible();
    await expectNoSeriousViolations(page, "Accept invitation unavailable state");
  });

  test("invitations page with an issued link has no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const tenant = await createTenant(request, token);

    await uiLogin(page);
    await page.goto("/invitations");
    await page.getByRole("button", { name: "Add invitation" }).click();
    await page.locator("#invitation-tenant").selectOption(String(tenant.id));
    await page.getByRole("button", { name: "Send invitation", exact: true }).click();
    await expect(page.getByLabel("Invitation link", { exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectNoSeriousViolations(page, "Invitations page with issued link panel");
  });

  test("documents page has no serious or critical WCAG violations", async ({ page }) => {
    await uiLogin(page);
    await page.goto("/documents");
    await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
    await expectNoSeriousViolations(page, "Documents page");
  });

  test("register page has no serious or critical WCAG violations", async ({ page }) => {
    await page.goto("/register");
    await expect(
      page.getByRole("heading", { name: "Registration is by invitation" }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, "Register page");
  });

  test("404 page has no serious or critical WCAG violations", async ({ page }) => {
    await page.goto("/does-not-exist");
    await expect(page.getByText(/404|not found/i).first()).toBeVisible();
    await expectNoSeriousViolations(page, "404 page");
  });

  test("open mobile navigation drawer has no serious or critical WCAG violations", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await uiLogin(page);
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    const dialog = page.getByRole("dialog", { name: "Navigation" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Units" })).toBeVisible();
    await expectNoSeriousViolations(page, "Mobile navigation drawer");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("delete confirmation dialog has no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);

    await uiLogin(page);
    await page.goto("/properties");
    await page.getByRole("button", { name: `Delete property ${property.name}` }).click();
    const dialog = page.getByRole("alertdialog", { name: "Delete property" });
    await expect(dialog).toBeVisible();
    await expectNoSeriousViolations(page, "Delete confirmation dialog");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("modal traps Tab focus inside and restores it on Escape", async ({ page }) => {
    await uiLogin(page);
    await page.goto("/properties");
    const trigger = page.getByRole("button", { name: "Add Property" });
    await trigger.click();

    const dialog = page.getByRole("dialog", { name: "Create property" });
    await expect(dialog).toBeVisible();
    await expect(page.locator("#prop-name")).toBeFocused();

    const activeElementInsideDialog = () =>
      page.evaluate(() => {
        const open = document.querySelector('[role="dialog"]');
        return open?.contains(document.activeElement) ?? false;
      });

    // Tabbing forward past the last control wraps back to the first.
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press("Tab");
      expect(await activeElementInsideDialog()).toBe(true);
    }
    // Shift+Tab from the first control wraps to the last.
    await page.locator("#prop-name").focus();
    await page.keyboard.press("Shift+Tab");
    expect(await activeElementInsideDialog()).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("tenants page error state has no serious or critical WCAG violations", async ({ page }) => {
    await uiLogin(page);
    await page.route(/\/api\/tenants(\?.*)?$/, (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Simulated tenant list failure" }),
      }),
    );

    await page.goto("/tenants");
    await expect(page.getByText("Failed to load tenants.")).toBeVisible();
    await expectNoSeriousViolations(page, "Tenants page error state");
  });

  test("overview landing page has no serious or critical WCAG violations", async ({ page }) => {
    await page.goto("/overview");
    await expect(
      page.getByRole("heading", { name: /Architectural clarity for modern rental portfolios/i }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, "Overview landing page");
  });

  test("property 360 detail hub has no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const property = await createProperty(request, token);

    await uiLogin(page);
    await page.goto(`/properties/${property.id}`);
    await expect(page.getByRole("heading", { name: property.name })).toBeVisible();
    await expectNoSeriousViolations(page, "Property 360 detail hub");
  });

  test("tenant 360 detail hub has no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const tenant = await createTenant(request, token);

    await uiLogin(page);
    await page.goto(`/tenants/${tenant.id}`);
    await expect(
      page.getByRole("heading", { name: `${tenant.firstName} ${tenant.lastName}` }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, "Tenant 360 detail hub");
  });

  test("lease 360 detail hub and record payment drawer have no serious or critical WCAG violations", async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request);
    const { lease } = await leaseFixture(request, token);

    await uiLogin(page);
    await page.goto(`/leases/${lease.id}`);
    await expect(page.getByRole("heading", { name: /Lease LSE-/ })).toBeVisible();
    await expectNoSeriousViolations(page, "Lease 360 detail hub");

    await page.getByRole("button", { name: "Record Payment" }).click();
    const dialog = page.getByRole("dialog", { name: "Record payment" });
    await expect(dialog).toBeVisible();
    await expectNoSeriousViolations(page, "Lease 360 record payment drawer");
  });
});
