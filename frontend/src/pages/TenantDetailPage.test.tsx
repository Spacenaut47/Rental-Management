import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import TenantDetailPage from "./TenantDetailPage";
import { paged, postRequestBody, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

const currentMonth = new Date().toISOString().slice(0, 7);

const tenant = {
  id: 1,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@test.local",
  phone: "555-0100",
  createdAt: "2026-01-01T00:00:00Z",
};

const property = {
  id: 1,
  name: "Alpha Property",
  addressLine1: "1 Main Street",
  city: "Springfield",
  state: "IL",
  zip: "62701",
  country: "USA",
  createdAt: "2026-01-01T00:00:00Z",
};

const unit = {
  id: 1,
  propertyId: 1,
  unitNumber: "2A",
  bedrooms: 2,
  bathrooms: 1,
  rent: 1250,
  sizeSqFt: 800,
  isOccupied: true,
};

const lease = {
  id: 1,
  unitId: 1,
  tenantId: 1,
  propertyName: "Alpha Property",
  unitNumber: "2A",
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1250,
  securityDeposit: 500,
  isActive: true,
  storedIsActive: true,
  createdAtUtc: "2026-01-01T00:00:00Z",
};

const payment = {
  id: 1,
  leaseId: 1,
  paidOnUtc: `${currentMonth}-02T00:00:00Z`,
  amount: 1250,
  method: 3,
  reference: "REF-1",
  notes: "Monthly rent",
};

const maintenance = {
  id: 1,
  propertyId: 1,
  unitId: 1,
  tenantId: 1,
  title: "Leaking tap",
  description: "Kitchen tap drips",
  priority: 3,
  status: 1,
  createdAtUtc: "2026-01-03T00:00:00Z",
};

const agreement = {
  id: 1,
  leaseId: 1,
  tenantId: 1,
  propertyId: 1,
  unitId: 1,
  status: "PendingSignature",
  version: 1,
  propertyName: "Alpha Property",
  unitNumber: "2A",
  tenantName: "Ada Lovelace",
  tenantEmail: "ada@test.local",
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1250,
  securityDeposit: 500,
  paymentDueDay: 5,
  termsText: "Standard terms.",
  contentSha256: "abc123",
  createdBy: "admin",
  createdAtUtc: "2026-01-01T00:00:00Z",
};

const invitation = {
  id: 1,
  tenantId: 1,
  email: "ada@test.local",
  createdBy: "admin",
  createdAtUtc: "2026-01-02T00:00:00Z",
  expiresAtUtc: "2026-01-09T00:00:00Z",
  acceptedAtUtc: "2026-01-03T00:00:00Z",
  revokedAtUtc: null,
  status: "Accepted",
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="route">{`${location.pathname}${location.search}`}</div>;
}

function renderTenant(route = "/tenants/1?tab=overview") {
  return renderWithProviders(
    <>
      <Routes>
        <Route path="/tenants/:id" element={<TenantDetailPage />} />
      </Routes>
      <LocationProbe />
    </>,
    { auth: authState("Admin"), route },
  );
}

function stubTenant() {
  return stubApi({
    "/api/tenants/1": tenant,
    "/api/tenants": paged([tenant]),
    "/api/leases": paged([lease]),
    "/api/units": paged([unit]),
    "/api/properties": paged([property]),
    "/api/maintenance": paged([maintenance]),
    "/api/documents": paged([agreement]),
    "/api/tenant-invitations": paged([invitation]),
    "/api/payments": paged([payment]),
  });
}

describe("TenantDetailPage", () => {
  it("renders contact details, current unit, portal status and lease overview", async () => {
    const fetchMock = stubTenant();
    renderTenant();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ada@test.local" })).toHaveAttribute(
      "href",
      "mailto:ada@test.local",
    );
    expect(screen.getByRole("link", { name: "555-0100" })).toHaveAttribute("href", "tel:555-0100");
    expect(screen.getAllByText("Alpha Property · Unit 2A").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Portal active").length).toBeGreaterThan(0);
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tenants" })).toHaveAttribute("href", "/tenants");
    expect(
      screen.getByRole("tab", { name: "Overview & Leases", selected: true }),
    ).toBeInTheDocument();
    expect(screen.getByText("Lease #1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Tenant" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record Payment" })).toBeInTheDocument();

    const urls = fetchMock.mock.calls.map(([input]) =>
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    expect(urls.some((url) => url.includes("/api/payments/lease/"))).toBe(false);
    expect(urls.some((url) => url.includes("/api/units"))).toBe(false);
    expect(urls.some((url) => url.includes("/api/properties"))).toBe(false);
  });

  it("does not compute a current balance from an inactive lease", async () => {
    const fetchMock = stubApi({
      "/api/tenants/1": tenant,
      "/api/leases": paged([{ ...lease, isActive: false }]),
      "/api/units": paged([unit]),
      "/api/properties": paged([property]),
      "/api/maintenance": paged([]),
      "/api/documents": paged([]),
      "/api/tenant-invitations": paged([invitation]),
    });
    renderTenant();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("No active lease").length).toBeGreaterThan(0);
    expect(screen.getByText("0 active leases")).toBeInTheDocument();
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
    const urls = fetchMock.mock.calls.map(([input]) =>
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    expect(urls.some((url) => url.includes("/api/payments"))).toBe(false);
  });

  it("summarizes payments per active lease when a tenant has multiple active leases", async () => {
    const secondLease = { ...lease, id: 2, unitId: 2, unitNumber: "3B", monthlyRent: 1000 };
    const secondUnit = { ...unit, id: 2, unitNumber: "3B" };
    stubApi({
      "/api/tenants/1": tenant,
      "/api/leases": paged([lease, secondLease]),
      "/api/units": paged([unit, secondUnit]),
      "/api/properties": paged([property]),
      "/api/maintenance": paged([]),
      "/api/documents": paged([]),
      "/api/tenant-invitations": paged([invitation]),
      "/api/payments": paged([
        payment,
        { ...payment, id: 2, leaseId: 2, amount: 500, paidOnUtc: "2025-01-01T00:00:00Z" },
      ]),
    });
    renderTenant();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$2,250.00")).toBeInTheDocument();
    expect(await screen.findByText("Lease #2: $500.00")).toBeInTheDocument();
    expect(screen.getByText("Lease #1: $1,250.00")).toBeInTheDocument();
    expect(screen.getByText("Lease #2: $1,000.00")).toBeInTheDocument();
    expect(screen.getByText("Per active lease")).toBeInTheDocument();
  });

  it("switches tabs and syncs the selected tab with the URL", async () => {
    stubTenant();
    const { user } = renderTenant();

    await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" });

    await user.click(screen.getByRole("tab", { name: "Payment Ledger" }));
    expect(await screen.findByText("Payment #1")).toBeInTheDocument();
    expect(screen.getByText("Bank transfer")).toBeInTheDocument();
    expect(screen.getByText("REF-1 • Monthly rent")).toBeInTheDocument();
    expect(screen.getByTestId("route")).toHaveTextContent("/tenants/1?tab=payments");

    await user.click(screen.getByRole("tab", { name: "Maintenance Requests" }));
    expect(await screen.findByText("Leaking tap")).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByTestId("route")).toHaveTextContent("/tenants/1?tab=maintenance");

    await user.click(screen.getByRole("tab", { name: "Documents & Agreements" }));
    expect(await screen.findByText("Agreement #1 · v1")).toBeInTheDocument();
    expect(screen.getByText("Pending signature")).toBeInTheDocument();
    expect(screen.getByText("Invitation history")).toBeInTheDocument();
    expect(await screen.findByText("Accepted")).toBeInTheDocument();
    expect(screen.getByTestId("route")).toHaveTextContent("/tenants/1?tab=documents");

    await user.click(screen.getByRole("tab", { name: "Overview & Leases" }));
    expect(screen.getByTestId("route")).toHaveTextContent("/tenants/1?tab=overview");
    expect(await screen.findByText("Tenant overview")).toBeInTheDocument();
  });

  it("honors a deep-linked tab", async () => {
    stubTenant();
    renderTenant("/tenants/1?tab=maintenance");

    expect(await screen.findByText("Leaking tap")).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Maintenance Requests", selected: true }),
    ).toBeInTheDocument();
  });

  it("opens the edit tenant and record payment sheets", async () => {
    const fetchMock = stubTenant();
    const { user } = renderTenant();
    await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" });

    await user.click(screen.getByRole("button", { name: "Edit Tenant" }));
    const editDialog = await screen.findByRole("dialog", { name: "Edit tenant" });
    expect(within(editDialog).getByLabelText("First Name")).toHaveValue("Ada");
    await user.clear(within(editDialog).getByLabelText("First Name"));
    await user.type(within(editDialog).getByLabelText("First Name"), "Grace");
    await user.click(within(editDialog).getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Record Payment" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Record payment" });
    expect(within(paymentDialog).getByLabelText("Lease")).toHaveValue("1");
    expect(within(paymentDialog).getByLabelText("Amount (USD)")).toHaveValue(1250);
    await user.click(within(paymentDialog).getByRole("button", { name: "Save Payment" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await postRequestBody(fetchMock)).not.toHaveProperty("paidOnUtc");

    await user.click(screen.getByRole("button", { name: "Record Payment" }));
    const pastPaymentDialog = await screen.findByRole("dialog", { name: "Record payment" });
    fireEvent.change(within(pastPaymentDialog).getByLabelText("Paid on"), {
      target: { value: "2026-01-15" },
    });
    await user.click(within(pastPaymentDialog).getByRole("button", { name: "Save Payment" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await postRequestBody(fetchMock)).toMatchObject({
      paidOnUtc: "2026-01-15T00:00:00Z",
    });
  });

  it("hides management-only actions for Staff and skips invitation queries", async () => {
    const fetchMock = stubApi({
      "/api/tenants/1": tenant,
      "/api/leases": paged([lease]),
      "/api/units": paged([unit]),
      "/api/properties": paged([property]),
      "/api/maintenance": paged([maintenance]),
      "/api/documents": paged([agreement]),
      "/api/payments": paged([payment]),
    });
    renderWithProviders(
      <Routes>
        <Route path="/tenants/:id" element={<TenantDetailPage />} />
      </Routes>,
      { auth: authState("Staff"), route: "/tenants/1" },
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Portal status restricted").length).toBeGreaterThan(0);
    expect(screen.getByText("Managed by Admin or Manager")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Tenant" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record Payment" })).not.toBeInTheDocument();
    const urls = fetchMock.mock.calls.map(([input]) =>
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    expect(urls.some((url) => url.includes("/tenant-invitations"))).toBe(false);
  });

  it("shows a not-found card with a back link for a missing tenant", async () => {
    stubApi({});
    renderTenant("/tenants/999");

    expect(await screen.findByRole("heading", { name: "Tenant not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to tenants" })).toHaveAttribute(
      "href",
      "/tenants",
    );
  });

  it("shows a not-found card for a non-numeric tenant id without fetching", async () => {
    const fetchMock = stubApi({});
    renderTenant("/tenants/not-a-number");

    expect(await screen.findByRole("heading", { name: "Tenant not found" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pre-fills tenant when opening New Lease from tenant hub", async () => {
    stubTenant();
    const { user } = renderTenant();
    await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" });

    await user.click(screen.getByRole("button", { name: "New Lease" }));
    const dialog = await screen.findByRole("dialog", { name: "New Lease" });
    expect(within(dialog).getByLabelText("Primary Tenant")).toHaveValue("1");
  });

  it("fetches all payment pages for the tenant summary and payment ledger when payments exceed 200 items", async () => {
    const page1Items = Array.from({ length: 200 }, (_, i) => ({
      ...payment,
      id: i + 1,
      amount: 10,
    }));
    const page2Items = [{ ...payment, id: 201, amount: 50 }];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const raw =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const parsed = new URL(raw, "http://localhost");
        const path = parsed.pathname;
        let body: unknown = { message: "Not found" };
        let status = 200;

        if (path === "/api/tenants/1") body = tenant;
        else if (path === "/api/leases") body = paged([lease]);
        else if (path === "/api/tenant-invitations") body = paged([invitation]);
        else if (path === "/api/payments") {
          const page = Number(parsed.searchParams.get("page") ?? "1");
          body =
            page === 1
              ? { items: page1Items, page: 1, pageSize: 200, total: 201 }
              : { items: page2Items, page: 2, pageSize: 200, total: 201 };
        } else {
          status = 404;
        }

        return new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const { user } = renderTenant();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("$2,050.00")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Payment Ledger" }));
    expect(await screen.findByText("Payment #201")).toBeInTheDocument();
    expect(screen.getAllByText(/Payment #/)).toHaveLength(201);
  });
});
