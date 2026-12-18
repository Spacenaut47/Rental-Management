import { expect, test } from "@playwright/test";
import { openCommandPalette, uiLogin } from "./helpers";

test.use({
  viewport: { width: 1280, height: 800 },
  colorScheme: "light",
});

const screenshotOptions = {
  animations: "disabled" as const,
  caret: "hide" as const,
  scale: "css" as const,
  maxDiffPixelRatio: 0.02,
};

test.describe("Visual regression", () => {
  test("login page matches the approved screenshot", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();

    // Hide transient/dynamic regions (alerts, the live navbar clock) so the
    // snapshot stays deterministic.
    await page.addStyleTag({
      content: '[role="alert"], [role="timer"] { visibility: hidden !important; }',
    });

    await expect(page).toHaveScreenshot("login-page.png", screenshotOptions);
  });

  test("open command palette matches the approved screenshot", async ({ page }) => {
    await uiLogin(page);
    await openCommandPalette(page);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toHaveScreenshot("command-palette.png", screenshotOptions);
  });
});
