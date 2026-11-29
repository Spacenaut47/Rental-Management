import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openCommandPalette, uiLogin } from "./helpers";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const seriousImpacts = ["serious", "critical"];

async function expectNoSeriousViolations(page: Page, pageName: string) {
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
  const violations = results.violations
    .filter((violation) => seriousImpacts.includes(violation.impact ?? ""))
    .map((violation) => ({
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

  test("open command palette has no serious or critical WCAG violations", async ({ page }) => {
    await uiLogin(page);
    await openCommandPalette(page);

    await expectNoSeriousViolations(page, "Open command palette");
  });
});
