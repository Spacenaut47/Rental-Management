/// <reference types="node" />
import { afterEach, describe, expect, it, vi } from "vitest";
import { File as NodeFile } from "node:buffer";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import TenantPortalPage from "./TenantPortalPage";
import { stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

const pngPhoto = (name = "photo.png") =>
  new NodeFile([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, {
    type: "image/png",
  }) as unknown as File;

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
  charges: [
    {
      periodStartUtc: "2026-03-01T00:00:00Z",
      dueDateUtc: "2026-04-01T00:00:00Z",
      amount: 1000,
      paid: 500,
      remaining: 500,
    },
  ],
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
  updatedAtUtc: null,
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
  termsText: "Terms of the agreement.",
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

  it("shows the rent due hero with lease, next due date, and balance", async () => {
    stubPortal();
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Alpha · Unit 1A" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Apr 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("Payment due")).toBeInTheDocument();
    // Hero amount and rent-balance amount both show the outstanding balance.
    expect(screen.getAllByText("$500.00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "Report Issue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View Lease Agreement" })).toBeInTheDocument();
  });

  it("shows a paid in full badge when there is no balance due", async () => {
    stubPortal({
      "/api/tenant-portal/rent-summary": [{ ...rentSummary, balanceDue: 0, charges: [] }],
    });
    renderPage();

    expect(await screen.findByText("Paid in full")).toBeInTheDocument();
  });

  it("shows the tenant's own profile, lease, payments, and requests", async () => {
    stubPortal();
    renderPage();

    expect(await screen.findByText("Test Tenant")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Alpha · Unit 1A" })).toBeInTheDocument();
    expect(screen.getByText("REF-1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Leaking tap" })).toBeInTheDocument();
    expect(screen.getByText("Bank transfer")).toBeInTheDocument();
    expect(screen.getAllByText("Paid").length).toBeGreaterThanOrEqual(2);
  });

  it("renders the maintenance progress stepper for each status", async () => {
    stubPortal({
      "/api/tenant-portal/maintenance": pagedOf([
        maintenance,
        { ...maintenance, id: 5, title: "Heater", status: 2, updatedAtUtc: "2026-03-12T00:00:00Z" },
        { ...maintenance, id: 6, title: "Window", status: 4, updatedAtUtc: "2026-03-14T00:00:00Z" },
      ]),
    });
    renderPage();

    const openProgress = await screen.findByRole("list", { name: "Progress for Leaking tap" });
    expect(within(openProgress).getByText("Submitted").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );

    const inProgress = screen.getByRole("list", { name: "Progress for Heater" });
    expect(within(inProgress).getByText("In progress").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(within(inProgress).getByText("Mar 12, 2026")).toBeInTheDocument();

    const resolved = screen.getByRole("list", { name: "Progress for Window" });
    expect(within(resolved).getByText("Resolved").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(within(resolved).getByText("Completed")).toBeInTheDocument();
    expect(within(resolved).getByText("Mar 14, 2026")).toBeInTheDocument();
  });

  it("marks closed maintenance requests as a terminal closed state", async () => {
    stubPortal({
      "/api/tenant-portal/maintenance": pagedOf([{ ...maintenance, status: 5 }]),
    });
    renderPage();

    const progress = await screen.findByRole("list", { name: "Progress for Leaking tap" });
    expect(within(progress).getByText("Closed").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    // Status badge and stepper label both show the closed state.
    expect(screen.getAllByText("Closed").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("Resolved")).not.toBeInTheDocument();
  });

  it("marks void agreements as destructive", async () => {
    stubPortal({
      "/api/tenant-portal/agreements": pagedOf([{ ...pendingAgreement, status: "Void" }]),
    });
    renderPage();

    const badge = await screen.findByText("Void");
    expect(badge).toHaveClass("text-danger-dark");
  });

  it("sums balances across multiple active leases in the hero", async () => {
    stubPortal({
      "/api/tenant-portal/leases": [lease, { ...lease, id: 8, unitId: 12, unitNumber: "2B" }],
      "/api/tenant-portal/rent-summary": [
        rentSummary,
        { ...rentSummary, leaseId: 8, unitNumber: "2B", balanceDue: 250 },
      ],
    });
    renderPage();

    expect(await screen.findByText("$750.00")).toBeInTheDocument();
  });

  it("saves contact details and submits a maintenance request from the sheet", async () => {
    stubPortal();
    const { user } = renderPage();

    await screen.findByText("Test Tenant");
    const phone = screen.getByLabelText("Phone");
    await user.clear(phone);
    await user.type(phone, "555-0199");
    await user.click(screen.getByRole("button", { name: "Save contact details" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Contact details saved.");

    await user.click(screen.getByRole("button", { name: "New request" }));
    await user.type(screen.getByLabelText("Title"), "Broken heater");
    await user.type(screen.getByLabelText("Description"), "No heat in the bedroom.");
    await user.click(screen.getByRole("button", { name: "Submit request" }));

    await waitFor(() =>
      expect(screen.getByText("Maintenance request submitted.")).toBeInTheDocument(),
    );
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  });

  it("shows empty states when there is nothing to display", async () => {
    stubPortal({
      "/api/tenant-portal/leases": [],
      "/api/tenant-portal/payments": pagedOf([]),
      "/api/tenant-portal/rent-summary": [],
      "/api/tenant-portal/maintenance": pagedOf([]),
      "/api/tenant-portal/agreements": pagedOf([]),
    });
    const { user } = renderPage();

    expect(
      await screen.findByText("No lease is currently linked to your account."),
    ).toBeInTheDocument();
    expect(screen.getByText("No payments have been recorded yet.")).toBeInTheDocument();
    expect(screen.getByText("You have no maintenance requests yet.")).toBeInTheDocument();
    expect(screen.getByText("No rent balance is available for your account.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New request" }));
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

  it("lets the tenant review and sign a pending agreement in the signing dialog", async () => {
    stubPortal();
    const { user } = renderPage();

    expect(await screen.findByText("Pending signature")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign agreement 9" }));

    const dialog = await screen.findByRole("dialog", { name: "Lease agreement · Unit 1A" });
    expect(within(dialog).getByText("Terms of the agreement.")).toBeInTheDocument();
    // Monthly rent and security deposit share the same amount.
    expect(within(dialog).getAllByText("$1,000.00").length).toBeGreaterThanOrEqual(2);

    // Signer name is prefilled from the profile.
    expect(within(dialog).getByLabelText("Type your full name to sign")).toHaveValue("Test Tenant");
    const signButton = within(dialog).getByRole("button", { name: "Sign electronically" });
    expect(signButton).toBeDisabled();

    await user.click(within(dialog).getByRole("checkbox"));
    expect(signButton).toBeEnabled();
    await user.click(signButton);

    expect(await screen.findByText(/Agreement signed\. Thank you/)).toBeInTheDocument();
  });

  it("opens the agreement dialog from the rent hero", async () => {
    stubPortal();
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "View Lease Agreement" }));
    expect(
      await screen.findByRole("dialog", { name: "Lease agreement · Unit 1A" }),
    ).toBeInTheDocument();
  });

  it("shows signature details for an already signed agreement", async () => {
    stubPortal({
      "/api/tenant-portal/agreements": pagedOf([
        {
          ...pendingAgreement,
          status: "Signed",
          tenantSignerName: "Test Tenant",
          tenantSignedAtUtc: "2026-03-05T00:00:00Z",
        },
      ]),
    });
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Review agreement 9" }));
    const dialog = await screen.findByRole("dialog", { name: "Lease agreement · Unit 1A" });
    expect(within(dialog).getByText("Signature details")).toBeInTheDocument();
    expect(within(dialog).getByText(/Test Tenant · Mar 5, 2026/)).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Sign electronically" }),
    ).not.toBeInTheDocument();
  });

  it("shows the lease summary in the agreement dialog when none has been issued", async () => {
    stubPortal({ "/api/tenant-portal/agreements": pagedOf([]) });
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "View Lease Agreement" }));
    const dialog = await screen.findByRole("dialog", { name: "Lease agreement" });
    expect(within(dialog).getByText(/No lease agreement has been issued yet/)).toBeInTheDocument();
    expect(within(dialog).getAllByText("$1,000.00").length).toBeGreaterThanOrEqual(2);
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

  it("clears pending photos and photo errors when the maintenance sheet is closed or submitted", async () => {
    const fetchMock = stubPortal();
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(raw, "http://localhost").pathname;
      const method = request.method ?? "GET";
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (path === "/api/tenant-portal/maintenance" && method === "POST") {
        return json({ ...maintenance, id: 42, title: "Broken heater" }, 201);
      }
      if (path === "/api/tenant-portal/maintenance/42/attachments" && method === "POST") {
        return json(
          {
            id: 1,
            maintenanceRequestId: 42,
            fileName: "photo.png",
            contentType: "image/png",
            sizeBytes: 4,
            uploadedBy: "testtenant",
            createdAtUtc: "2026-03-11T00:00:00Z",
          },
          201,
        );
      }
      return baseImpl(input);
    });

    const { user } = renderPage();
    await screen.findByText("Test Tenant");
    await user.click(screen.getByRole("button", { name: "New request" }));
    const sheet = await screen.findByRole("dialog", { name: "Report a maintenance issue" });
    await waitFor(() => expect(within(sheet).getByLabelText("Unit")).toHaveValue("11"));

    fireEvent.change(within(sheet).getByLabelText("Photos (optional)"), {
      target: { files: [new File(["bad"], "notes.txt", { type: "text/plain" })] },
    });
    expect(await within(sheet).findByRole("alert")).toHaveTextContent(
      "Choose JPEG, PNG, or WebP images.",
    );

    const photo = pngPhoto();
    fireEvent.change(within(sheet).getByLabelText("Photos (optional)"), {
      target: { files: [photo] },
    });
    expect(within(sheet).getByText("photo.png")).toBeInTheDocument();
    expect(within(sheet).queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.change(within(sheet).getByLabelText("Photos (optional)"), {
      target: { files: [new File(["bad"], "again.txt", { type: "text/plain" })] },
    });
    expect(await within(sheet).findByRole("alert")).toHaveTextContent(
      "Choose JPEG, PNG, or WebP images.",
    );

    await user.click(within(sheet).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "New request" }));
    const reopened = await screen.findByRole("dialog", { name: "Report a maintenance issue" });
    expect(within(reopened).queryByText("photo.png")).not.toBeInTheDocument();
    expect(within(reopened).queryByRole("alert")).not.toBeInTheDocument();

    await user.type(within(reopened).getByLabelText("Title"), "Broken heater");
    fireEvent.change(within(reopened).getByLabelText("Photos (optional)"), {
      target: { files: [photo] },
    });
    expect(within(reopened).getByText("photo.png")).toBeInTheDocument();
    await user.click(within(reopened).getByRole("button", { name: "Submit request" }));

    expect(await screen.findByText("Maintenance request submitted.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const calls = fetchMock.mock.calls.map(([input]) => {
      const request = input as Request;
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return `${request.method ?? "GET"} ${new URL(raw, "http://localhost").pathname}`;
    });
    expect(calls).toContain("POST /api/tenant-portal/maintenance");
    expect(calls).toContain("POST /api/tenant-portal/maintenance/42/attachments");

    await user.click(screen.getByRole("button", { name: "New request" }));
    const afterSubmit = await screen.findByRole("dialog", { name: "Report a maintenance issue" });
    expect(within(afterSubmit).queryByText("photo.png")).not.toBeInTheDocument();
    expect(within(afterSubmit).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("disables photo selection and removal while the maintenance request is submitting", async () => {
    let resolveCreate: ((response: Response) => void) | undefined;
    const fetchMock = stubPortal();
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(raw, "http://localhost").pathname;
      const method = request.method ?? "GET";

      if (path === "/api/tenant-portal/maintenance" && method === "POST") {
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      }
      if (path === "/api/tenant-portal/maintenance/42/attachments" && method === "POST") {
        return new Response(
          JSON.stringify({
            id: 1,
            maintenanceRequestId: 42,
            fileName: "photo.png",
            contentType: "image/png",
            sizeBytes: 4,
            uploadedBy: "testtenant",
            createdAtUtc: "2026-03-11T00:00:00Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return baseImpl(input);
    });

    const { user } = renderPage();
    await screen.findByText("Test Tenant");
    await user.click(screen.getByRole("button", { name: "New request" }));
    const sheet = await screen.findByRole("dialog", { name: "Report a maintenance issue" });
    await waitFor(() => expect(within(sheet).getByLabelText("Unit")).toHaveValue("11"));
    await user.type(within(sheet).getByLabelText("Title"), "Broken heater");

    const photoInput = within(sheet).getByLabelText("Photos (optional)");
    fireEvent.change(photoInput, { target: { files: [pngPhoto()] } });
    expect(photoInput).toBeEnabled();
    const remove = within(sheet).getByRole("button", { name: "Remove photo.png" });
    expect(remove).toBeEnabled();

    await user.click(within(sheet).getByRole("button", { name: "Submit request" }));
    expect(await within(sheet).findByRole("button", { name: "Submitting..." })).toBeDisabled();
    expect(photoInput).toBeDisabled();
    expect(remove).toBeDisabled();
    expect(resolveCreate).toBeDefined();

    resolveCreate?.(
      new Response(JSON.stringify({ ...maintenance, id: 42, title: "Broken heater" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await screen.findByText("Maintenance request submitted.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
