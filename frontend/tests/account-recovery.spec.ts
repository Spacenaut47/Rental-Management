import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createTenantAccount,
  requestPasswordResetToken,
  uiLogin,
} from "./helpers";

const newPassword = "Recovered@12345";

async function loginStatus(
  request: Parameters<typeof apiLogin>[0],
  usernameOrEmail: string,
  password: string,
) {
  const response = await request.post("/api/auth/login", {
    data: { usernameOrEmail, password },
  });
  return response.status();
}

test.describe.serial("Account recovery", () => {
  test("forgot-password page gives the same confirmation for unknown identifiers", async ({
    page,
  }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Username or email").fill("nobody-at-all@test.local");
    await page.getByRole("button", { name: "Send reset link" }).click();

    await expect(
      page.getByText(/If an account matches, a password reset link has been sent/),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to sign in" })).toBeVisible();
  });

  test("forgot-password API returns an identical 202 for known and unknown identifiers", async ({
    request,
  }) => {
    const account = await createTenantAccount(request);

    const known = await request.post("/api/auth/forgot-password", {
      data: { emailOrUsername: account.email },
    });
    const unknown = await request.post("/api/auth/forgot-password", {
      data: { emailOrUsername: "definitely-not-a-user@test.local" },
    });

    expect(known.status()).toBe(202);
    expect(unknown.status()).toBe(202);
    expect(await known.json()).toEqual(await unknown.json());
  });

  test("resets a tenant password through the emailed link and revokes earlier sessions", async ({
    page,
    request,
  }) => {
    const account = await createTenantAccount(request);
    const earlierToken = account.token;

    const token = await requestPasswordResetToken(request, account.email);

    await page.goto(`/reset-password?token=${encodeURIComponent(token)}`);
    await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm new password").fill(newPassword);
    await page.getByRole("button", { name: "Save new password" }).click();

    await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
    await expect(page.getByText("Sign in with your new password.")).toBeVisible();

    // The token issued before the reset is rejected because the security stamp rotated.
    expect(
      (await request.get("/api/auth/me", { headers: authHeaders(earlierToken) })).status(),
    ).toBe(401);

    expect(await loginStatus(request, account.username, account.password)).toBe(401);
    expect(await loginStatus(request, account.username, newPassword)).toBe(200);

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: newPassword },
      "My tenant portal",
    );
  });

  test("a reset token is single-use", async ({ page, request }) => {
    const account = await createTenantAccount(request);
    const token = await requestPasswordResetToken(request, account.email);

    const first = await request.post("/api/auth/reset-password", {
      data: { token, newPassword },
    });
    expect(first.status(), await first.text()).toBe(204);

    const replay = await request.post("/api/auth/reset-password", {
      data: { token, newPassword: "Another@12345" },
    });
    expect(replay.status()).toBe(400);
    expect((await replay.json()).detail).toBe("Password reset link is invalid or has expired.");

    await page.goto(`/reset-password?token=${encodeURIComponent(token)}`);
    await page.getByLabel("New password", { exact: true }).fill("Another@12345");
    await page.getByLabel("Confirm new password").fill("Another@12345");
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Password reset link is invalid or has expired.",
    );
  });

  test("requesting a second reset revokes the first token", async ({ request }) => {
    const account = await createTenantAccount(request);

    const firstToken = await requestPasswordResetToken(request, account.email);
    const secondToken = await requestPasswordResetToken(request, account.email);
    expect(secondToken).not.toBe(firstToken);

    const stale = await request.post("/api/auth/reset-password", {
      data: { token: firstToken, newPassword },
    });
    expect(stale.status()).toBe(400);

    const fresh = await request.post("/api/auth/reset-password", {
      data: { token: secondToken, newPassword },
    });
    expect(fresh.status(), await fresh.text()).toBe(204);
  });

  test("rejects unknown reset tokens and weak passwords", async ({ request }) => {
    const account = await createTenantAccount(request);
    const token = await requestPasswordResetToken(request, account.email);

    const unknown = await request.post("/api/auth/reset-password", {
      data: { token: "not-a-real-token", newPassword },
    });
    expect(unknown.status()).toBe(400);
    expect((await unknown.json()).detail).toBe("Password reset link is invalid or has expired.");

    const weak = await request.post("/api/auth/reset-password", {
      data: { token, newPassword: "weak" },
    });
    expect(weak.status()).toBe(400);

    // The token survives failed validation attempts and can still be used.
    const valid = await request.post("/api/auth/reset-password", {
      data: { token, newPassword },
    });
    expect(valid.status(), await valid.text()).toBe(204);
  });

  test("reset page explains a missing token and client-side password mismatches", async ({
    page,
  }) => {
    await page.goto("/reset-password");
    await expect(page.getByText("This reset link is missing a token.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Request a new link" })).toBeVisible();

    await page.goto("/reset-password?token=some-token");
    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm new password").fill("Different@12345");
    await expect(page.getByText("Passwords do not match.")).toBeVisible();
    await page.getByLabel("New password", { exact: true }).fill("short");
    await expect(page.getByText("Password must be at least 8 characters.")).toBeVisible();
  });

  test("recovery is reachable from the sign-in page", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  });

  test("empty submit on reset password shows validation errors", async ({ page }) => {
    await page.goto("/reset-password?token=dummy-token");
    await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByText("Password must be at least 8 characters.")).toBeVisible();
  });
});
