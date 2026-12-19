import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import TenantPortalPage from "./TenantPortalPage";
import { stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

const profile = {
  tenantId: 3,
  firstName: "Test",
  lastName: "Tenant",
  email: "tenant@test.local",
  phone: "555-0100",
  accountEmail: "tenant@test.local",
  username: "testtenant",
};

const lease = {
  id: 7,
  unitId: 11,
  unitNumber: "1A",
  propertyId: 2,
  propertyName: "Alpha",
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1000,
  securityDeposit: 1000,
  isActive: true,
};

const rentSummary = {
  leaseId: 7,
  unitNumber: "1A",
  monthlyRent: 1000,
  asOfUtc: "2026-03-15T00:00:00Z",
  totalCharged: 3000,
  totalPaid: 2500,
  balanceDue: 500,
  creditBalance: 0,
  isComplete: true,
  charges: [],
};

const payment = {
  id: 1,
  leaseId: 7,
  unitNumber: "1A",
  paidOnUtc: "2026-03-01T00:00:00Z",
  amount: 1000,
  method: 3,
  reference: "REF-1",
};

const maintenance = {
  id: 4,
  propertyId: 2,
  propertyName: "Alpha",
  unitId: 11,
  unitNumber: "1A",
  title: "Leaking tap",
  description: "Kitchen tap drips.",
  priority: 2,
  status: 1,
  createdAtUtc: "2026-03-10T00:00:00Z",
};

const pendingAgreement = {
  id: 9,
  leaseId: 7,
  tenantId: 3,
  propertyId: 2,
  unitId: 11,
  status: "PendingSignature",
  version: 1,
  propertyName: "Alpha",
  unitNumber: "1A",
  tenantName: "Test Tenant",
  tenantEmail: "tenant@test.local",
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1000,
  securityDeposit: 1000,
  paymentDueDay: 1,
  termsText: "Terms",
  contentSha256: "abc123",
  issuedAtUtc: "2026-03-01T00:00:00Z",
  expiresAtUtc: "2026-03-31T00:00:00Z",
  managerSignerName: "admin",
  managerSignedAtUtc: "2026-03-01T00:00:00Z",
  tenantSignerName: null,
  tenantSignedAtUtc: null,
  tenantConsentText: null,
  tenantConsentAtUtc: null,
  voidedAtUtc: null,
  voidReason: null,
  createdBy: "admin",
  createdAtUtc: "2026-03-01T00:00:00Z",
  updatedAtUtc: null,
};

const pagedOf = <T,>(items: T[]) => ({ items, page: 1, pageSize: 10, total: items.length });

function stubPortal(overrides: Record<string, unknown> = {}) {
  return stubApi({
    "/api/tenant-portal/profile": profile,
    "/api/tenant-portal/leases": [lease],
    "/api/tenant-portal/payments": pagedOf([payment]),
    "/api/tenant-portal/rent-summary": [rentSummary],
    "/api/tenant-portal/maintenance": pagedOf([maintenance]),
    // Sign route must precede the list prefix so prefix matching picks it.
    "/api/tenant-portal/agreements/9/sign": { ...pendingAgreement, status: "Signed" },
    "/api/tenant-portal/agreements": pagedOf([pendingAgreement]),
    ...overrides,
  });
}

function renderPage() {
  return renderWithProviders(<TenantPortalPage />, {
    auth: authState("Tenant"),
    route: "/tenant",
  });
}

describe("TenantPortalPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the tenant's own profile, lease, balance, payments, and requests", async () => {
    stubPortal();
    renderPage();

    expect(await screen.findByText("Test Tenant")).toBeInTheDocument();
    // Lease card, agreements section, and maintenance request context.
    expect(screen.getAllByText(/Alpha · Unit 1A/)).toHaveLength(3);
    expect(screen.getByText("$500.00")).toBeInTheDocument();
    expect(screen.getByText("REF-1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Leaking tap" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Alpha · 1A" })).toBeInTheDocument();
  });

  it("saves contact details and submits a maintenance request", async () => {
    stubPortal();
    const { user } = renderPage();

    await screen.findByText("Test Tenant");
    const phone = screen.getByLabelText("Phone");
    await user.clear(phone);
    await user.type(phone, "555-0199");
    await user.click(screen.getByRole("button", { name: "Save contact details" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Contact details saved.");

    await user.type(screen.getByLabelText("Title"), "Broken heater");
    await user.type(screen.getByLabelText("Description"), "No heat in the bedroom.");
    await user.click(screen.getByRole("button", { name: "Submit request" }));

    await waitFor(() =>
      expect(screen.getByText("Maintenance request submitted.")).toBeInTheDocument(),
    );
  });

  it("shows empty states when there is nothing to display", async () => {
    stubPortal({
      "/api/tenant-portal/leases": [],
      "/api/tenant-portal/payments": pagedOf([]),
      "/api/tenant-portal/rent-summary": [],
      "/api/tenant-portal/maintenance": pagedOf([]),
      "/api/tenant-portal/agreements": pagedOf([]),
    });
    renderPage();

    expect(
      await screen.findByText("No lease is currently linked to your account."),
    ).toBeInTheDocument();
    expect(screen.getByText("No payments have been recorded yet.")).toBeInTheDocument();
    expect(screen.getByText("You have no maintenance requests yet.")).toBeInTheDocument();
    expect(screen.getByText("No rent balance is available for your account.")).toBeInTheDocument();
    expect(
      screen.getByText("A request can be submitted when you have an active lease."),
    ).toBeInTheDocument();
  });

  it("opens a printable receipt from payment history", async () => {
    stubPortal();
    const { user } = renderPage();

    await screen.findByText("REF-1");
    await user.click(screen.getByRole("button", { name: "View Receipt" }));
    const dialog = await screen.findByRole("dialog", { name: "Payment Receipt" });
    expect(within(dialog).getByText("REC-1")).toBeInTheDocument();
    expect(within(dialog).getByText("Test Tenant")).toBeInTheDocument();
    expect(within(dialog).getByText("Alpha · Unit 1A")).toBeInTheDocument();
    expect(within(dialog).getByText("$1,000.00")).toBeInTheDocument();
    expect(within(dialog).getByText("Mar 1, 2026")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Print Receipt" })).toBeInTheDocument();
  });

  it("lets the tenant review and sign a pending agreement", async () => {
    stubPortal();
    const { user } = renderPage();

    expect(await screen.findByText("Pending signature")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign agreement 9" }));

    // Signer name is prefilled from the profile.
    expect(screen.getByLabelText("Type your full name to sign")).toHaveValue("Test Tenant");
    const signButton = screen.getByRole("button", { name: "Sign electronically" });
    expect(signButton).toBeDisabled();

    await user.click(screen.getByRole("checkbox"));
    expect(signButton).toBeEnabled();
    await user.click(signButton);

    expect(await screen.findByText(/Agreement signed\. Thank you/)).toBeInTheDocument();
  });

  it("shows error states when the portal API fails", async () => {
    stubApi({});
    renderPage();

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]).toHaveTextContent("Not found");
  });

  it("shows an error alert when downloading an agreement PDF fails", async () => {
    const fetchMock = stubPortal();
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/pdf")) return new Response(null, { status: 500 });
      return baseImpl(input);
    });
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Download PDF agreement 9" }));

    expect(
      await screen.findByText("The agreement PDF could not be downloaded. Please try again."),
    ).toBeInTheDocument();
  });

  it("updates open receipt details once profile and leases finish loading", async () => {
    let resolveProfile: ((value: Response) => void) | undefined;
    const fetchMock = stubPortal();
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/tenant-portal/profile")) {
        return new Promise<Response>((resolve) => {
          resolveProfile = resolve;
        });
      }
      return baseImpl(input);
    });
    const { user } = renderPage();

    await screen.findByText("REF-1");
    await user.click(screen.getByRole("button", { name: "View Receipt" }));

    const dialog = await screen.findByRole("dialog", { name: "Payment Receipt" });
    expect(within(dialog).getByRole("status")).toHaveTextContent("Loading receipt details…");
    expect(within(dialog).getByRole("button", { name: "Print Receipt" })).toBeDisabled();

    resolveProfile?.(
      new Response(JSON.stringify(profile), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    expect(await within(dialog).findByText("Test Tenant")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Print Receipt" })).toBeEnabled();
  });
});
