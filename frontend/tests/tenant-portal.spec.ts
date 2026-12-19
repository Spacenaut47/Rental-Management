import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createLease,
  createPayment,
  createProperty,
  createTenantAccount,
  createTenantInvitation,
  createTenantPortalFixture,
  createUnit,
  uiLogin,
  unique,
  utcDate,
} from "./helpers";

test.describe("Tenant portal", () => {
  test("shows the linked lease and accepts a maintenance request", async ({ page, request }) => {
    const adminToken = await apiLogin(request);
    const property = await createProperty(request, adminToken);
    const unit = await createUnit(request, adminToken, property.id);
    const signup = await createTenantInvitation(request);
    await createLease(request, adminToken, unit.id, signup.tenant.id);

    const accepted = await request.post("/api/tenant-invitations/accept", {
      data: {
        token: signup.invitation.token,
        username: signup.username,
        password: signup.password,
      },
    });
    expect(accepted.status(), await accepted.text()).toBe(200);

    await uiLogin(
      page,
      { usernameOrEmail: signup.username, password: signup.password },
      "My tenant portal",
    );

    await expect(
      page.getByRole("heading", {
        level: 2,
        name: new RegExp(`${property.name}.*${unit.unitNumber}`),
      }),
    ).toBeVisible();
    await expect(page.getByText("Rent balance")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Payment history" })).toBeVisible();

    await page.getByRole("button", { name: "New request" }).click();
    await page.getByLabel("Title").fill("Leaking kitchen tap");
    await page.getByLabel("Description").fill("The kitchen tap drips constantly.");
    await page.getByRole("button", { name: "Submit request" }).click();

    await expect(page.getByText("Maintenance request submitted.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Leaking kitchen tap" })).toBeVisible();
  });

  test("updates contact phone and persists it across reloads", async ({ page, request }) => {
    const account = await createTenantAccount(request);
    const phone = "555-0199";

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );
    await page.getByLabel("Phone").fill(phone);
    await page.getByRole("button", { name: "Save contact details" }).click();
    await expect(page.getByText("Contact details saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Phone")).toHaveValue(phone);

    const profile = await request.get("/api/tenant-portal/profile", {
      headers: authHeaders(account.token),
    });
    expect((await profile.json()).phone).toBe(phone);
  });

  test("shows empty states when no lease is linked", async ({ page, request }) => {
    const account = await createTenantAccount(request);

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );

    await expect(page.getByText("No lease is currently linked to your account.")).toBeVisible();
    await expect(page.getByText("No rent balance is available for your account.")).toBeVisible();
    await expect(page.getByText("No payments have been recorded yet.")).toBeVisible();
    await expect(page.getByText("You have no maintenance requests yet.")).toBeVisible();
    await page.getByRole("button", { name: "New request" }).click();
    await expect(
      page.getByText("A request can be submitted when you have an active lease."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit request" })).toBeDisabled();
  });

  test("shows staff-recorded payments in payment history", async ({ page, request }) => {
    const fixture = await createTenantPortalFixture(request);
    const payment = await createPayment(request, fixture.adminToken, fixture.lease.id, 432.5);

    await uiLogin(
      page,
      {
        usernameOrEmail: fixture.account.username,
        password: fixture.account.password,
      },
      "My tenant portal",
    );

    const history = page.getByRole("heading", { name: "Payment history" });
    await expect(history).toBeVisible();
    await expect(page.getByText(payment.reference)).toBeVisible();
    await expect(page.locator("tr", { hasText: payment.reference })).toContainText("$432.50");
  });

  test("cannot submit maintenance for an expired lease", async ({ page, request }) => {
    const adminToken = await apiLogin(request);
    const property = await createProperty(request, adminToken);
    const unit = await createUnit(request, adminToken, property.id);
    const account = await createTenantAccount(request);
    await createLease(request, adminToken, unit.id, account.tenant.id, {
      startDateUtc: utcDate(-30),
      endDateUtc: utcDate(-1),
    });

    await uiLogin(
      page,
      { usernameOrEmail: account.username, password: account.password },
      "My tenant portal",
    );
    await expect(page.getByText("Not active")).toBeVisible();
    await page.getByRole("button", { name: "New request" }).click();
    await expect(page.getByRole("button", { name: "Submit request" })).toBeDisabled();

    const response = await request.post("/api/tenant-portal/maintenance", {
      headers: authHeaders(account.token),
      data: { unitId: unit.id, title: unique("Late leak") },
    });
    expect(response.status()).toBe(400);
  });

  test("maintenance submissions appear with their status and survive reload", async ({
    page,
    request,
  }) => {
    const fixture = await createTenantPortalFixture(request);
    const title = unique("Broken lock");

    await uiLogin(
      page,
      {
        usernameOrEmail: fixture.account.username,
        password: fixture.account.password,
      },
      "My tenant portal",
    );
    await page.getByRole("button", { name: "New request" }).click();
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Description").fill("The front door lock sticks.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await expect(page.getByText("Maintenance request submitted.")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Open", { exact: true }).first()).toBeVisible();
  });

  test("payment history is paged with working controls", async ({ page, request }) => {
    const fixture = await createTenantPortalFixture(request);
    for (let i = 0; i < 12; i++) {
      await createPayment(request, fixture.adminToken, fixture.lease.id, 100 + i);
    }

    await uiLogin(
      page,
      {
        usernameOrEmail: fixture.account.username,
        password: fixture.account.password,
      },
      "My tenant portal",
    );

    const history = page.getByRole("region", { name: "Payment history" });
    await expect(history.locator("tbody tr")).toHaveCount(10);
    await expect(history.getByText(/Page 1 of 2/)).toBeVisible();

    await history.getByRole("button", { name: "Next page" }).click();
    await expect(history.locator("tbody tr")).toHaveCount(2);
    await expect(history.getByText(/Page 2 of 2/)).toBeVisible();

    await history.getByRole("button", { name: "Previous page" }).click();
    await expect(history.locator("tbody tr")).toHaveCount(10);
  });

  test("shows an alert when an agreement PDF cannot be downloaded", async ({ page, request }) => {
    const fixture = await createTenantPortalFixture(request);
    const headers = authHeaders(fixture.adminToken);
    const create = await request.post("/api/documents", {
      headers,
      data: { leaseId: fixture.lease.id },
    });
    expect(create.status(), await create.text()).toBe(201);
    const agreement = await create.json();
    const issue = await request.post(`/api/documents/${agreement.id}/issue`, {
      headers,
      data: { managerSignerName: "Pat Manager" },
    });
    expect(issue.status(), await issue.text()).toBe(200);

    await page.route("**/api/tenant-portal/agreements/*/pdf", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ detail: "PDF service unavailable." }),
      }),
    );

    await uiLogin(
      page,
      {
        usernameOrEmail: fixture.account.username,
        password: fixture.account.password,
      },
      "My tenant portal",
    );
    await page.getByRole("button", { name: `Download PDF agreement ${agreement.id}` }).click();

    await expect(page.getByRole("alert")).toContainText(
      "The agreement PDF could not be downloaded. Please try again.",
    );
  });

  test("keeps the signature action disabled until a signer name is entered", async ({
    page,
    request,
  }) => {
    const fixture = await createTenantPortalFixture(request);
    const headers = authHeaders(fixture.adminToken);
    const create = await request.post("/api/documents", {
      headers,
      data: { leaseId: fixture.lease.id },
    });
    const agreement = await create.json();
    const issue = await request.post(`/api/documents/${agreement.id}/issue`, {
      headers,
      data: { managerSignerName: "Pat Manager" },
    });
    expect(issue.status(), await issue.text()).toBe(200);

    await uiLogin(
      page,
      {
        usernameOrEmail: fixture.account.username,
        password: fixture.account.password,
      },
      "My tenant portal",
    );
    await page.getByRole("button", { name: `Sign agreement ${agreement.id}` }).click();

    const signerName = page.getByLabel("Type your full name to sign");
    const sign = page.getByRole("button", { name: "Sign electronically" });
    await expect(signerName).toHaveValue("Test Tenant");

    await signerName.fill("");
    await page.getByLabel(/I confirm that I have read and agree/).check();
    await expect(sign).toBeDisabled();

    await signerName.fill("   ");
    await expect(sign).toBeDisabled();

    await signerName.fill("Test Tenant");
    await expect(sign).toBeEnabled();
  });
});
