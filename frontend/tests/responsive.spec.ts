import { expect, test, type Page } from "@playwright/test";
import { createTenantAccount, uiLogin } from "./helpers";

const mobile = { width: 390, height: 844 } as const;
const smallPhone = { width: 360, height: 740 } as const;
const tablet = { width: 820, height: 1180 } as const;
const desktop = { width: 1280, height: 800 } as const;

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe("Responsive layout", () => {
  test("login stays usable on a phone viewport", async ({ page }) => {
    await page.setViewportSize(smallPhone);
    await page.goto("/login");

    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    await page.getByPlaceholder("Username or Email").fill("admin");
    await page.getByPlaceholder("Password").fill("Admin@12345");
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Forgot password?" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("sidebar is hidden below md and visible on tablet and desktop", async ({ page }) => {
    await page.setViewportSize(desktop);
    await uiLogin(page);
    await expect(page.locator("aside")).toBeVisible();
    await expect(page.locator("aside").getByRole("link", { name: "Properties" })).toBeVisible();

    await page.setViewportSize(mobile);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.locator("aside")).toBeHidden();
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize(tablet);
    await expect(page.locator("aside")).toBeVisible();

    await page.setViewportSize(smallPhone);
    await expect(page.locator("aside")).toBeHidden();
  });

  test("navbar identity text and command palette trigger collapse on small screens", async ({
    page,
  }) => {
    await uiLogin(page);

    await page.setViewportSize(mobile);
    await expect(page.locator("header").getByText(/Hi, admin/)).toBeHidden();
    await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize(desktop);
    await expect(page.locator("header").getByText(/Hi, admin/)).toBeVisible();
  });

  test("tenant portal remains readable on a phone viewport", async ({ page, request }) => {
    const account = await createTenantAccount(request);
    await page.setViewportSize(mobile);
    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );

    await expect(page.getByRole("heading", { name: "My profile" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "My lease" })).toBeVisible();
    await expect(page.getByText("No lease is currently linked to your account.")).toBeVisible();
    await expect(page.getByLabel("Phone")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("staff pages do not overflow horizontally on a phone viewport", async ({ page }) => {
    await page.setViewportSize(mobile);
    await uiLogin(page);

    for (const route of [
      "/properties",
      "/tenants",
      "/units",
      "/leases",
      "/payments",
      "/maintenance",
      "/documents",
      "/invitations",
      "/admin/audit",
    ]) {
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });

  for (const [label, size] of [
    ["390x844", mobile],
    ["360x740", smallPhone],
  ] as const) {
    test(`mobile navigation drawer opens, navigates, and closes (${label})`, async ({ page }) => {
      await page.setViewportSize(size);
      await uiLogin(page);

      const trigger = page.getByRole("button", { name: "Open navigation menu" });
      await expect(trigger).toBeVisible();
      await trigger.click();

      const dialog = page.getByRole("dialog", { name: "Navigation" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Units" })).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Documents" })).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Audit" })).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await dialog.getByRole("link", { name: "Units" }).click();
      await expect(page).toHaveURL(/\/units$/);
      await expect(dialog).toHaveCount(0);

      await trigger.click();
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
  }
});
