import { expect, test } from "@playwright/test";
import { extractTokenFromBody } from "./emailSink";
import {
  apiLogin,
  authHeaders,
  createTenant,
  createTenantAccount,
  createTenantInvitation,
  revokeTenantInvitation,
  uiLogin,
  unique,
  waitForCapturedEmail,
} from "./helpers";

test.describe("Tenant invitations", () => {
  test("staff create an invitation in the UI and can copy the link", async ({ page, request }) => {
    const token = await apiLogin(request);
    const tenant = await createTenant(request, token);

    await uiLogin(page);
    await page.goto("/invitations");
    await page.getByRole("button", { name: "Add invitation" }).click();
    await page.locator("#invitation-tenant").selectOption(String(tenant.id));
    await page.getByRole("button", { name: "Send invitation", exact: true }).click();

    await expect(page.getByText("Invitation created.")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: `Invitation link for ${tenant.email}` }),
    ).toBeVisible();
    const link = page.getByLabel("Invitation link", { exact: true });
    await expect(link).toHaveValue(/\/accept-invitation\?token=.+/);
    await expect(page.getByRole("button", { name: "Copy Invite Link" })).toBeVisible();

    const row = page.locator("tr", { hasText: tenant.email });
    await expect(row).toContainText("Pending");
    await expect(
      row.getByRole("button", { name: `Resend invitation for ${tenant.email}` }),
    ).toBeVisible();
    await expect(
      row.getByRole("button", { name: `Revoke invitation for ${tenant.email}` }),
    ).toBeVisible();
  });

  test("resending in the UI invalidates the previous link", async ({ page, request }) => {
    const signup = await createTenantInvitation(request);

    await uiLogin(page);
    await page.goto("/invitations");
    const row = page.locator("tr", { hasText: signup.tenant.email });
    await row.getByRole("button", { name: `Resend invitation for ${signup.tenant.email}` }).click();

    await expect(
      page.getByText("Invitation reissued. The previous link no longer works."),
    ).toBeVisible();
    const newUrl = await page.getByLabel("Invitation link", { exact: true }).inputValue();
    const newToken = new URL(newUrl).searchParams.get("token");
    expect(newToken).toBeTruthy();
    expect(newToken).not.toBe(signup.invitation.token);

    const oldValidation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(signup.invitation.token)}`,
    );
    expect(oldValidation.status()).toBe(400);

    const newValidation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(newToken!)}`,
    );
    expect(newValidation.status()).toBe(200);
  });

  test("revoking in the UI disables the link", async ({ page, request }) => {
    const signup = await createTenantInvitation(request);

    await uiLogin(page);
    await page.goto("/invitations");
    const row = page.locator("tr", { hasText: signup.tenant.email });
    await row.getByRole("button", { name: `Revoke invitation for ${signup.tenant.email}` }).click();

    await expect(page.getByText("Invitation revoked.")).toBeVisible();
    await expect(row).toContainText("Revoked");

    const validation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(signup.invitation.token)}`,
    );
    expect(validation.status()).toBe(400);

    const accept = await request.post("/api/tenant-invitations/accept", {
      data: {
        token: signup.invitation.token,
        username: signup.username,
        password: signup.password,
      },
    });
    expect(accept.status()).toBe(400);
  });

  test("accepts an invitation delivered by email (captured sink)", async ({ page, request }) => {
    const signup = await createTenantInvitation(request);

    const message = await waitForCapturedEmail(
      signup.tenant.email,
      "Set up your tenant portal account",
    );
    const token = extractTokenFromBody(message.body, "/accept-invitation");
    expect(token).toBe(signup.invitation.token);

    await page.goto(`/accept-invitation?token=${encodeURIComponent(token!)}`);
    await page.getByLabel("Username").fill(signup.username);
    await page.getByLabel("Password", { exact: true }).fill(signup.password);
    await page.getByLabel("Confirm password").fill(signup.password);
    await page.getByRole("button", { name: "Create my account" }).click();

    await expect(page).toHaveURL(/\/tenant$/);
    await expect(page.getByRole("heading", { name: "My tenant portal" })).toBeVisible();
  });

  test("an accepted token cannot be replayed or resurrected", async ({ request }) => {
    const account = await createTenantAccount(request);
    const headers = authHeaders(account.adminToken);

    const validation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(account.invitation.token)}`,
    );
    expect(validation.status()).toBe(400);

    const replay = await request.post("/api/tenant-invitations/accept", {
      data: {
        token: account.invitation.token,
        username: unique("replay"),
        password: "Tenant@12345",
      },
    });
    expect(replay.status()).toBe(400);

    const resend = await request.post(`/api/tenant-invitations/${account.invitation.id}/resend`, {
      headers,
    });
    expect(resend.status()).toBe(409);

    const revoke = await request.post(`/api/tenant-invitations/${account.invitation.id}/revoke`, {
      headers,
    });
    expect(revoke.status()).toBe(409);
  });

  test("creating a second invitation while one is pending returns a conflict", async ({
    request,
  }) => {
    const signup = await createTenantInvitation(request);
    const headers = authHeaders(signup.adminToken);

    const second = await request.post("/api/tenant-invitations", {
      headers,
      data: { tenantId: signup.tenant.id },
    });
    expect(second.status()).toBe(409);
    const detail = (await second.json()).detail as string;
    expect(detail).toContain("already pending");
    expect(detail).toContain("Resend");

    // The original link is untouched: creation must not revoke it.
    const validation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(signup.invitation.token)}`,
    );
    expect(validation.status()).toBe(200);

    const list = await request.get(`/api/tenant-invitations?tenantId=${signup.tenant.id}`, {
      headers,
    });
    const statuses = (await list.json()).items.map((item: { status: string }) => item.status);
    expect(statuses.filter((status: string) => status === "Pending")).toHaveLength(1);
  });

  test("concurrent creates for the same tenant produce exactly one invitation", async ({
    request,
  }) => {
    const adminToken = await apiLogin(request);
    const tenant = await createTenant(request, adminToken);
    const headers = authHeaders(adminToken);
    const create = () =>
      request.post("/api/tenant-invitations", { headers, data: { tenantId: tenant.id } });

    const [first, second] = await Promise.all([create(), create()]);
    const statuses = [first.status(), second.status()].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const list = await request.get(`/api/tenant-invitations?tenantId=${tenant.id}`, { headers });
    const pending = (await list.json()).items.filter(
      (item: { status: string }) => item.status === "Pending",
    );
    expect(pending).toHaveLength(1);
  });

  test("creating an invitation after revoking the previous one succeeds", async ({ request }) => {
    const signup = await createTenantInvitation(request);
    await revokeTenantInvitation(request, signup.adminToken, signup.invitation.id);

    const recreated = await request.post("/api/tenant-invitations", {
      headers: authHeaders(signup.adminToken),
      data: { tenantId: signup.tenant.id },
    });
    expect(recreated.status(), await recreated.text()).toBe(201);
    const recreatedBody = await recreated.json();
    expect(recreatedBody.token).not.toBe(signup.invitation.token);

    const validation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(recreatedBody.token)}`,
    );
    expect(validation.status()).toBe(200);
  });

  test("UI shows the pending conflict and offers Resend for the existing invitation", async ({
    page,
    request,
  }) => {
    const signup = await createTenantInvitation(request);

    await uiLogin(page);
    await page.goto("/invitations");
    const row = page.locator("tr", { hasText: signup.tenant.email });
    await expect(row).toContainText("Pending");

    await page.getByRole("button", { name: "Add invitation" }).click();
    await page.locator("#invitation-tenant").selectOption(String(signup.tenant.id));
    await page.getByRole("button", { name: "Send invitation", exact: true }).click();

    const alert = page.getByRole("alert").filter({ hasText: "already pending" });
    await expect(alert).toBeVisible();
    const resendButton = alert.getByRole("button", {
      name: `Resend invitation for ${signup.tenant.email}`,
    });
    await expect(resendButton).toBeVisible();

    await resendButton.click();
    await expect(
      page.getByText("Invitation reissued. The previous link no longer works."),
    ).toBeVisible();
    const newUrl = await page.getByLabel("Invitation link", { exact: true }).inputValue();
    expect(new URL(newUrl).searchParams.get("token")).not.toBe(signup.invitation.token);

    const oldValidation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(signup.invitation.token)}`,
    );
    expect(oldValidation.status()).toBe(400);
  });

  test("rejects invitations for missing or already-linked tenants", async ({ request }) => {
    const adminToken = await apiLogin(request);
    const headers = authHeaders(adminToken);

    const missing = await request.post("/api/tenant-invitations", {
      headers,
      data: { tenantId: 999999 },
    });
    expect(missing.status()).toBe(404);

    const account = await createTenantAccount(request);
    const linked = await request.post("/api/tenant-invitations", {
      headers,
      data: { tenantId: account.tenant.id },
    });
    expect(linked.status()).toBe(409);
  });

  test("invitation management endpoints require manager-or-admin staff", async ({ request }) => {
    const account = await createTenantAccount(request);
    const tenantHeaders = authHeaders(account.token);
    const signup = await createTenantInvitation(request);

    expect((await request.get("/api/tenant-invitations")).status()).toBe(401);
    expect(
      (await request.get("/api/tenant-invitations", { headers: tenantHeaders })).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/tenant-invitations", {
          headers: tenantHeaders,
          data: { tenantId: signup.tenant.id },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post(`/api/tenant-invitations/${signup.invitation.id}/resend`, {
          headers: tenantHeaders,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post(`/api/tenant-invitations/${signup.invitation.id}/revoke`, {
          headers: tenantHeaders,
        })
      ).status(),
    ).toBe(403);

    // Validate/accept stay anonymous.
    const validation = await request.get(
      `/api/tenant-invitations/validate?token=${encodeURIComponent(signup.invitation.token)}`,
    );
    expect(validation.status()).toBe(200);
  });

  test("shows the unavailable state for a bogus invitation token", async ({ page }) => {
    await page.goto("/accept-invitation?token=bogus-token");
    await expect(page.getByRole("heading", { name: "Invitation unavailable" })).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("Invitation is invalid or has expired.");
  });
});
