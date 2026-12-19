import { expect, test } from "@playwright/test";
import {
  apiLogin,
  authHeaders,
  createTenantAccount,
  createTenantPortalFixture,
  uiLogin,
} from "./helpers";

test.describe("Lease agreements", () => {
  test("staff generate a draft from a lease, edit it, and issue it for signature", async ({
    page,
    request,
  }) => {
    const fixture = await createTenantPortalFixture(request);
    const headers = authHeaders(fixture.adminToken);

    await uiLogin(page);
    await page.goto("/documents");
    await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();

    await page.getByRole("button", { name: "Add agreement" }).click();
    await page.locator("#document-lease").selectOption(String(fixture.lease.id));
    await page.getByRole("button", { name: "Generate draft" }).click();

    await expect(page.getByText("Draft agreement generated from the lease terms.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save draft" })).toBeVisible();

    await page.getByLabel("Monthly rent").fill("1300");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.")).toBeVisible();

    const list = await request.get("/api/documents?status=Draft", { headers });
    const draft = (await list.json()).items.find(
      (item: { leaseId: number }) => item.leaseId === fixture.lease.id,
    );
    expect(draft).toBeTruthy();
    expect(draft.monthlyRent).toBe(1300);

    const pdf = await request.get(`/api/documents/${draft.id}/pdf`, { headers });
    expect(pdf.status()).toBe(200);
    const pdfText = (await pdf.body()).toString("latin1");
    expect(pdfText.startsWith("%PDF")).toBe(true);
    expect(pdfText).toContain(`Agreement #${draft.id}`);
    expect(pdfText).not.toContain("Agreement #0");
    expect(pdfText).toContain("$1,300.00");
    expect(pdfText).toContain("Pending tenant signature");

    await page.getByLabel("Manager signature (typed name)").fill("Pat Manager");
    await page.getByRole("button", { name: "Sign & issue to tenant" }).click();
    await expect(page.getByText("Agreement issued to the tenant for signature.")).toBeVisible();

    // Issued drafts are no longer editable.
    const edit = await request.put(`/api/documents/${draft.id}`, {
      headers,
      data: {
        startDateUtc: draft.startDateUtc,
        endDateUtc: draft.endDateUtc,
        monthlyRent: 1,
        securityDeposit: 1,
        paymentDueDay: 1,
        termsText: "Changed after issue",
      },
    });
    expect(edit.status()).toBe(409);
  });

  test("tenant reviews and signs a pending agreement in the portal", async ({ page, request }) => {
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

    await uiLogin(
      page,
      {
        usernameOrEmail: fixture.account.username,
        password: fixture.account.password,
      },
      "My tenant portal",
    );

    await expect(page.getByRole("heading", { name: "Lease agreements" })).toBeVisible();
    await expect(page.getByText("Pending signature")).toBeVisible();
    await page.getByRole("button", { name: `Sign agreement ${agreement.id}` }).click();

    await expect(page.getByLabel("Type your full name to sign")).toHaveValue("Test Tenant");
    const signButton = page.getByRole("button", { name: "Sign electronically" });
    await expect(signButton).toBeDisabled();
    await page.getByLabel(/I confirm that I have read and agree/).check();
    await expect(signButton).toBeEnabled();
    await signButton.click();

    await expect(page.getByText(/Agreement signed\. Thank you/)).toBeVisible();
    await expect(page.getByText(/Signed by Test Tenant/)).toBeVisible();

    const signed = await request.get(`/api/documents/${agreement.id}`, { headers });
    const signedBody = await signed.json();
    expect(signedBody.status).toBe("Signed");
    expect(signedBody.tenantSignerName).toBe("Test Tenant");
    expect(signedBody.managerSignerName).toBe("Pat Manager");
    expect(signedBody.contentSha256).toBeTruthy();

    const pdf = await request.get(`/api/documents/${agreement.id}/pdf`, { headers });
    const pdfText = (await pdf.body()).toString("latin1");
    expect(pdfText).toContain("Signed by: Pat Manager");
    expect(pdfText).toContain("Signed by: Test Tenant");
  });

  test("tenants cannot access another tenant's agreement", async ({ request }) => {
    const fixture = await createTenantPortalFixture(request);
    const adminToken = await apiLogin(request);
    const headers = authHeaders(fixture.adminToken);

    const create = await request.post("/api/documents", {
      headers,
      data: { leaseId: fixture.lease.id },
    });
    const agreement = await create.json();

    const byStaffEndpoint = await request.get(`/api/tenant-portal/agreements/${agreement.id}`, {
      headers: authHeaders(fixture.account.token),
    });
    // Owner can read it through the portal surface.
    expect(byStaffEndpoint.status()).toBe(200);

    const other = await createTenantAccount(request);
    const otherHeaders = authHeaders(other.token);

    expect(
      (
        await request.get(`/api/tenant-portal/agreements/${agreement.id}`, {
          headers: otherHeaders,
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.get(`/api/tenant-portal/agreements/${agreement.id}/pdf`, {
          headers: otherHeaders,
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.post(`/api/tenant-portal/agreements/${agreement.id}/sign`, {
          headers: otherHeaders,
          data: { signerName: "Other Person", consent: true },
        })
      ).status(),
    ).toBe(404);

    // Staff endpoints reject tenant tokens outright.
    expect(
      (await request.get(`/api/documents/${agreement.id}/pdf`, { headers: otherHeaders })).status(),
    ).toBe(403);
    expect(adminToken).toBeTruthy();
  });

  test("requires draft dates before saving an agreement", async ({ page, request }) => {
    const fixture = await createTenantPortalFixture(request);

    await uiLogin(page);
    await page.goto("/documents");
    await page.getByRole("button", { name: "Add agreement" }).click();
    await page.locator("#document-lease").selectOption(String(fixture.lease.id));
    await page.getByRole("button", { name: "Generate draft" }).click();
    await expect(page.getByText("Draft agreement generated from the lease terms.")).toBeVisible();

    await page.fill("#doc-start", "");
    await page.getByRole("button", { name: "Save draft" }).click();

    await expect(page.getByRole("alert")).toContainText("Lease start and end dates are required.");
  });

  test("voids a draft agreement once a reason is provided", async ({ page, request }) => {
    const fixture = await createTenantPortalFixture(request);
    const headers = authHeaders(fixture.adminToken);
    const create = await request.post("/api/documents", {
      headers,
      data: { leaseId: fixture.lease.id },
    });
    expect(create.status(), await create.text()).toBe(201);
    const agreement = await create.json();

    await uiLogin(page);
    await page.goto("/documents");
    await page.fill("#document-search", fixture.account.email);
    await page.getByRole("button", { name: `Void agreement ${agreement.id}` }).click();

    const reason = page.locator("#document-void-reason");
    const confirm = page.getByRole("button", { name: "Confirm void" });
    await expect(confirm).toBeDisabled();
    await reason.fill("ab");
    await expect(confirm).toBeDisabled();

    await reason.fill("Duplicate agreement");
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(page.getByText("Agreement voided.")).toBeVisible();
    await expect(page.getByRole("button", { name: `Void agreement ${agreement.id}` })).toHaveCount(
      0,
    );

    const voided = await request.get(`/api/documents/${agreement.id}`, { headers });
    expect((await voided.json()).status).toBe("Void");
  });

  test("renews a signed agreement into a new draft version", async ({ page, request }) => {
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
    const sign = await request.post(`/api/tenant-portal/agreements/${agreement.id}/sign`, {
      headers: authHeaders(fixture.account.token),
      data: { signerName: "Test Tenant", consent: true },
    });
    expect(sign.status(), await sign.text()).toBe(200);

    await uiLogin(page);
    await page.goto("/documents");
    await page.fill("#document-search", fixture.account.email);
    await page.getByRole("button", { name: `Renew agreement ${agreement.id}` }).click();

    await expect(page.getByText("Renewal agreement generated as a new draft.")).toBeVisible();
    await expect(page.getByRole("heading", { name: /version 2 \(Draft\)/ })).toBeVisible();

    const list = await request.get(
      `/api/documents?search=${encodeURIComponent(fixture.account.email)}&status=Draft`,
      { headers },
    );
    const renewed = (await list.json()).items.find(
      (item: { leaseId: number }) => item.leaseId === fixture.lease.id,
    );
    expect(renewed.version).toBe(2);
    expect(renewed.id).not.toBe(agreement.id);
  });

  test("surfaces an alert when a document PDF cannot be loaded", async ({ page, request }) => {
    const fixture = await createTenantPortalFixture(request);
    const headers = authHeaders(fixture.adminToken);
    const create = await request.post("/api/documents", {
      headers,
      data: { leaseId: fixture.lease.id },
    });
    const agreement = await create.json();

    await page.route("**/api/documents/*/pdf", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ detail: "PDF service unavailable." }),
      }),
    );

    await uiLogin(page);
    await page.goto("/documents");
    await page.fill("#document-search", fixture.account.email);

    const downloadResponse = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/documents/${agreement.id}/pdf`) && response.status() === 500,
    );
    await page.getByRole("button", { name: `Download PDF agreement ${agreement.id}` }).click();
    await downloadResponse;
    await expect(page.getByRole("alert")).toContainText(
      "The PDF could not be loaded. Please try again.",
    );

    const previewResponse = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/documents/${agreement.id}/pdf`) && response.status() === 500,
    );
    await page.getByRole("button", { name: `Preview agreement ${agreement.id} PDF` }).click();
    await previewResponse;
    await expect(page.getByRole("alert")).toContainText(
      "The PDF could not be loaded. Please try again.",
    );
  });
});
