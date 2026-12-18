import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { extractTokenFromBody, findCapturedEmails, type CapturedEmail } from "./emailSink";

export const adminCredentials = {
  usernameOrEmail: "admin",
  password: "Admin@12345",
};

export function unique(prefix: string): string {
  return `${prefix}-${Date.now()}-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

export function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export async function uiLogin(
  page: Page,
  credentials = adminCredentials,
  expectedHeading = "Dashboard",
) {
  await page.goto("/login");
  await page.getByPlaceholder("Username or Email").fill(credentials.usernameOrEmail);
  await page.getByPlaceholder("Password").fill(credentials.password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByRole("heading", { name: expectedHeading })).toBeVisible();
}

export async function apiLogin(request: APIRequestContext, credentials = adminCredentials) {
  const response = await request.post("/api/auth/login", { data: credentials });
  expect(response.status(), await response.text()).toBe(200);
  const body = await response.json();
  return body.accessToken as string;
}

export async function createProperty(
  request: APIRequestContext,
  token: string,
  name = unique("Property"),
) {
  const response = await request.post("/api/properties", {
    headers: authHeaders(token),
    data: {
      name,
      addressLine1: "1 Test Street",
      city: "Springfield",
      state: "IL",
      zip: "62701",
      country: "USA",
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function createTenant(
  request: APIRequestContext,
  token: string,
  email = `${unique("tenant")}@test.local`,
  overrides: { firstName?: string; lastName?: string; phone?: string } = {},
) {
  const response = await request.post("/api/tenants", {
    headers: authHeaders(token),
    data: {
      firstName: overrides.firstName ?? "Test",
      lastName: overrides.lastName ?? "Tenant",
      email,
      phone: overrides.phone ?? "555-0100",
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function createTenantInvitation(
  request: APIRequestContext,
  options: { username?: string; password?: string; email?: string } = {},
) {
  const adminToken = await apiLogin(request);
  const username = options.username ?? unique("tenantuser");
  const password = options.password ?? "Tenant@12345";
  const email = options.email ?? `${unique("tenant")}@test.local`;

  const tenant = await createTenant(request, adminToken, email);
  const response = await request.post("/api/tenant-invitations", {
    headers: authHeaders(adminToken),
    data: { tenantId: tenant.id },
  });
  expect(response.status(), await response.text()).toBe(201);
  const invitation = await response.json();

  return { adminToken, tenant, invitation, username, password, email };
}

export async function createTenantAccount(
  request: APIRequestContext,
  options: { username?: string; password?: string; email?: string } = {},
) {
  const context = await createTenantInvitation(request, options);
  const response = await request.post("/api/tenant-invitations/accept", {
    data: {
      token: context.invitation.token,
      username: context.username,
      password: context.password,
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  const auth = await response.json();

  return { ...context, token: auth.accessToken as string };
}

export async function createUnit(
  request: APIRequestContext,
  token: string,
  propertyId: number,
  unitNumber = unique("Unit"),
) {
  const response = await request.post("/api/units", {
    headers: authHeaders(token),
    data: {
      propertyId,
      unitNumber,
      bedrooms: 2,
      bathrooms: 1,
      rent: 1250,
      sizeSqFt: 800,
      isOccupied: false,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function createLease(
  request: APIRequestContext,
  token: string,
  unitId: number,
  tenantId: number,
  overrides: {
    startDateUtc?: string;
    endDateUtc?: string;
    monthlyRent?: number;
    securityDeposit?: number;
  } = {},
) {
  const startDateUtc = overrides.startDateUtc ?? new Date(Date.now() - 86_400_000).toISOString();
  const endDateUtc = overrides.endDateUtc ?? new Date(Date.now() + 30 * 86_400_000).toISOString();
  const response = await request.post("/api/leases", {
    headers: authHeaders(token),
    data: {
      unitId,
      tenantId,
      startDateUtc,
      endDateUtc,
      monthlyRent: overrides.monthlyRent ?? 1250,
      securityDeposit: overrides.securityDeposit ?? 500,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function createPayment(
  request: APIRequestContext,
  token: string,
  leaseId: number,
  amount = 1250,
) {
  const response = await request.post("/api/payments", {
    headers: authHeaders(token),
    data: {
      leaseId,
      amount,
      method: 3,
      reference: unique("PAY"),
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function createMaintenance(
  request: APIRequestContext,
  token: string,
  propertyId: number,
  unitId?: number,
  title = unique("Leak"),
) {
  const response = await request.post("/api/maintenance", {
    headers: authHeaders(token),
    data: { propertyId, unitId, title, description: "Automated test request", priority: 3 },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export function acceptDialogs(page: Page) {
  page.on("dialog", (dialog) => void dialog.accept());
}

export async function confirmDelete(page: Page) {
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
}

export async function selectFilter(page: Page, label: string, optionName: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: optionName, exact: true }).click();
}

export async function expectToast(page: Page, text: string | RegExp) {
  const toast = page
    .getByRole("status")
    .filter({ hasText: text })
    .or(page.getByRole("alert").filter({ hasText: text }));
  await expect(toast).toBeVisible();
}

export async function openCommandPalette(page: Page) {
  // Keep the pointer off the results list so hover does not override keyboard selection.
  await page.mouse.move(0, 0);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
}

export async function expectRow(page: Page, text: string | RegExp) {
  const row = page.locator("tbody tr, li", { hasText: text }).first();
  await expect(row).toBeVisible();
  return row;
}

/** Poll the Development email sink until a matching message arrives. */
export async function waitForCapturedEmail(
  to: string,
  subjectIncludes: string,
): Promise<CapturedEmail> {
  let found: CapturedEmail | undefined;
  await expect
    .poll(
      async () => {
        const messages = await findCapturedEmails(to, subjectIncludes);
        found = messages[0];
        return messages.length;
      },
      {
        message: `Expected a captured email to ${to} (${subjectIncludes})`,
        intervals: [250, 500, 1000, 2000],
        timeout: 15_000,
      },
    )
    .toBeGreaterThan(0);
  return found!;
}

/** Request a reset for a tenant account and return the token from the sink. */
export async function requestPasswordResetToken(
  request: APIRequestContext,
  email: string,
): Promise<string> {
  const response = await request.post("/api/auth/forgot-password", {
    data: { emailOrUsername: email },
  });
  expect(response.status(), await response.text()).toBe(202);
  const message = await waitForCapturedEmail(email.toLowerCase(), "Reset your");
  const token = extractTokenFromBody(message.body, "/reset-password");
  expect(token, "reset email should contain a token").toBeTruthy();
  return token!;
}

export async function resendTenantInvitation(
  request: APIRequestContext,
  token: string,
  invitationId: number,
) {
  const response = await request.post(`/api/tenant-invitations/${invitationId}/resend`, {
    headers: authHeaders(token),
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

export async function revokeTenantInvitation(
  request: APIRequestContext,
  token: string,
  invitationId: number,
) {
  const response = await request.post(`/api/tenant-invitations/${invitationId}/revoke`, {
    headers: authHeaders(token),
  });
  expect(response.status(), await response.text()).toBe(204);
}

export async function createPaymentWithDate(
  request: APIRequestContext,
  token: string,
  leaseId: number,
  amount: number,
  paidOnUtc: string,
  method = 3,
) {
  const response = await request.post("/api/payments", {
    headers: authHeaders(token),
    data: { leaseId, amount, method, reference: unique("PAY"), paidOnUtc },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

/** Tenant account plus an active lease/property/unit ready for portal tests. */
export async function createTenantPortalFixture(request: APIRequestContext) {
  const adminToken = await apiLogin(request);
  const property = await createProperty(request, adminToken);
  const unit = await createUnit(request, adminToken, property.id);
  const account = await createTenantAccount(request);
  const lease = await createLease(request, adminToken, unit.id, account.tenant.id);
  return { adminToken, property, unit, account, lease };
}

export function utcDate(daysFromNow: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date.toISOString();
}
