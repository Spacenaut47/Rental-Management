import { expect, test } from "@playwright/test";
import {
  adminCredentials,
  apiLogin,
  authHeaders,
  createTenantAccount,
  createTenantInvitation,
  unique,
  uiLogin,
} from "./helpers";

test.describe("Authentication", () => {
  test("logs in through the UI and shows the signed-in user", async ({ page }) => {
    await uiLogin(page);
    await expect(page.locator("header")).toContainText("Hi, admin");
  });

  test("keeps the session after reloading the page", async ({ page }) => {
    await uiLogin(page);
    await page.reload();

    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.locator("header")).toContainText("Hi, admin");
  });

  test("uses refresh-cookie lifecycle without storing tokens in localStorage", async ({ page }) => {
    await uiLogin(page);

    const storedAuth = await page.evaluate(() => ({
      token: window.localStorage.getItem("rm_token"),
      user: window.localStorage.getItem("rm_user"),
    }));
    expect(storedAuth.token).toBeNull();
    expect(storedAuth.user).toBeNull();

    const refreshPromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/auth/refresh") && response.request().method() === "POST",
    );
    await page.reload();
    const refreshResponse = await refreshPromise;
    expect(refreshResponse.status()).toBe(200);

    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.locator("header")).toContainText("Hi, admin");

    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("logs in with an email address", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("Username or Email").fill("admin@local.test");
    await page.getByPlaceholder("Password").fill(adminCredentials.password);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  });

  test("shows a clear error for invalid credentials", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("Username or Email").fill("admin");
    await page.getByPlaceholder("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByText("Invalid credentials.")).toBeVisible();
  });

  test("explains when the backend is unavailable during login", async ({ page }) => {
    await page.route("**/api/auth/login", (route) => route.abort("failed"));
    await page.goto("/login");
    await page.getByPlaceholder("Username or Email").fill("admin");
    await page.getByPlaceholder("Password").fill("test-password");
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page.getByRole("alert")).toContainText(
      "Unable to connect to the server. Please make sure the backend is running and try again.",
    );
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  });

  test("logs out and returns to the login page", async ({ page }) => {
    await uiLogin(page);
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("main").getByRole("link", { name: "Accept invitation" }),
    ).toBeVisible();
  });

  test("explains that registration requires a staff invitation", async ({ page }) => {
    await page.goto("/register");

    await expect(
      page.getByRole("heading", { name: "Registration is by invitation" }),
    ).toBeVisible();
    await expect(page.getByText("public registration is disabled")).toBeVisible();
    await expect(page.getByRole("link", { name: "I have an invitation link" })).toBeVisible();
  });

  test("accepts an invitation through the UI and opens the tenant portal", async ({
    page,
    request,
  }) => {
    const signup = await createTenantInvitation(request);

    await page.goto(`/accept-invitation?token=${encodeURIComponent(signup.invitation.token)}`);
    await expect(page.getByText(/Invitation for Test Tenant/)).toBeVisible();

    await page.getByLabel("Username").fill(signup.username);
    await page.getByLabel("Password", { exact: true }).fill(signup.password);
    await page.getByLabel("Confirm password").fill(signup.password);
    await page.getByRole("button", { name: "Create my account" }).click();

    await expect(page).toHaveURL(/\/tenant$/);
    await expect(page.getByRole("heading", { name: "My tenant portal" })).toBeVisible();
    await expect(page.getByRole("banner")).toContainText(signup.username);
  });

  test("API login returns a usable bearer token", async ({ request }) => {
    const token = await apiLogin(request);
    const response = await request.get("/api/auth/me", { headers: authHeaders(token) });
    expect(response.status()).toBe(200);
    const user = await response.json();
    expect(user.username).toBe("admin");
    expect(user.role).toBe(1);
  });

  test("API login rejects bad credentials with 401", async ({ request }) => {
    const response = await request.post("/api/auth/login", {
      data: { usernameOrEmail: "admin", password: "nope" },
    });
    expect(response.status()).toBe(401);
    expect((await response.json()).message).toBe("Invalid credentials.");
  });

  test("API registration is disabled and never creates an account", async ({ request }) => {
    const username = unique("tenantuser");
    const response = await request.post("/api/auth/register", {
      data: { username, email: `${username}@test.local`, password: "Tenant@12345" },
    });

    expect(response.status(), await response.text()).toBe(403);
    expect((await response.json()).message).toBe(
      "Public registration is disabled. Tenants must accept a staff invitation.",
    );

    const login = await request.post("/api/auth/login", {
      data: { usernameOrEmail: username, password: "Tenant@12345" },
    });
    expect(login.status()).toBe(401);
  });

  test("invitation acceptance rejects a duplicate username", async ({ request }) => {
    const existing = await createTenantAccount(request);
    const second = await createTenantInvitation(request, { username: existing.username });

    const response = await request.post("/api/tenant-invitations/accept", {
      data: {
        token: second.invitation.token,
        username: existing.username,
        password: second.password,
      },
    });
    expect(response.status()).toBe(409);
    expect((await response.json()).detail).toBe("Username already exists.");
  });

  test("API protects auth/me with bearer authentication", async ({ request }) => {
    expect((await request.get("/api/auth/me")).status()).toBe(401);
    const response = await request.get("/api/auth/me", {
      headers: { Authorization: "Bearer not-a-real-token" },
    });
    expect(response.status()).toBe(401);
  });

  test("API login is case-insensitive", async ({ request }) => {
    const account = await createTenantAccount(request, { username: unique("CaseUser") });

    const response = await request.post("/api/auth/login", {
      data: {
        usernameOrEmail: account.username.toUpperCase(),
        password: account.password,
      },
    });
    expect(response.status()).toBe(200);
  });

  test("invitation acceptance rejects duplicate usernames regardless of case", async ({
    request,
  }) => {
    const existing = await createTenantAccount(request);
    const second = await createTenantInvitation(request);

    const response = await request.post("/api/tenant-invitations/accept", {
      data: {
        token: second.invitation.token,
        username: existing.username.toUpperCase(),
        password: second.password,
      },
    });
    expect(response.status()).toBe(409);
    expect((await response.json()).detail).toBe("Username already exists.");
  });

  test("restores the deep-link target after login (state.from)", async ({ page }) => {
    await page.goto("/units?propertyId=1");
    // ProtectedRoute stores the original location in history.state, not URL params.
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByPlaceholder("Username or Email")).toBeVisible();

    await page.getByPlaceholder("Username or Email").fill(adminCredentials.usernameOrEmail);
    await page.getByPlaceholder("Password").fill(adminCredentials.password);
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page).toHaveURL("/units?propertyId=1");
    await expect(page.getByRole("heading", { name: "Units", exact: true })).toBeVisible();
  });

  test("logs out automatically when the API returns 401", async ({ page }) => {
    await uiLogin(page);

    // Set up the 401 mock before navigating so the RTK Query fetch on mount
    // hits the mocked endpoint and triggers logout.
    await page.route("**/api/properties*", (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ message: "Unauthorized." }),
      }),
    );

    await page.goto("/properties");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.evaluate(() => localStorage.getItem("rm_token"))).resolves.toBeNull();
  });

  test("clears a corrupt rm_user and redirects to login", async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => pageErrors.push(error));

    await page.addInitScript(() => {
      localStorage.setItem("rm_token", "stale-token");
      localStorage.setItem("rm_user", "{not-json");
    });
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(pageErrors).toEqual([]);
    await expect(page.evaluate(() => localStorage.getItem("rm_token"))).resolves.toBeNull();
    await expect(page.evaluate(() => localStorage.getItem("rm_user"))).resolves.toBeNull();
  });
});
