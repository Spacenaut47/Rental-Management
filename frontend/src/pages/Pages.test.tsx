import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import SortFields from "../components/ui/SortFields";
import AdminAuditPage from "./AdminAuditPage";
import LeasesPage from "./LeasesPage";
import MaintenancePage from "./MaintenancePage";
import PaymentsPage from "./PaymentsPage";
import PropertiesPage from "./PropertiesPage";
import TenantsPage from "./TenantsPage";
import UnitsPage from "./UnitsPage";

async function dialogClosed() {
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="route">{`${location.pathname}${location.search}`}</div>;
}

function stubObjectUrls() {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:test"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
  return vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
}

function requestUrl(input: RequestInfo | URL) {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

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
const tenant = {
  id: 1,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@test.local",
  phone: "555-0100",
  createdAt: "2026-01-01T00:00:00Z",
};
const unit = {
  id: 1,
  propertyId: property.id,
  unitNumber: "2A",
  bedrooms: 2,
  bathrooms: 1,
  rent: 1250,
  sizeSqFt: 800,
  isOccupied: false,
};
const lease = {
  id: 1,
  unitId: unit.id,
  tenantId: tenant.id,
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
  leaseId: lease.id,
  paidOnUtc: "2026-01-02T00:00:00Z",
  amount: 1250,
  method: 3,
  reference: "REF-1",
  notes: "January",
};
const maintenance = {
  id: 1,
  propertyId: property.id,
  unitId: unit.id,
  title: "Leaking tap",
  description: "Kitchen tap drips",
  priority: 3,
  status: 1,
  createdAtUtc: "2026-01-03T00:00:00Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("admin pages", () => {
  it("filters, creates, edits and deletes properties", async () => {
    stubApi({ "/api/properties": paged([property]) });
    const { user } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    expect(
      await screen.findByRole("button", { name: "Edit property Alpha Property" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter properties" }));
    await user.type(screen.getByLabelText("Search"), "Alpha");
    await user.click(screen.getByRole("button", { name: "Apply property filters" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Add property" }));
    await user.type(screen.getByLabelText("Name"), "New Property");
    await user.type(screen.getByLabelText("Address Line 1"), "2 Main Street");
    await user.type(screen.getByLabelText("City"), "Chicago");
    await user.type(screen.getByLabelText("State"), "IL");
    await user.type(screen.getByLabelText("ZIP / Postal"), "60601");
    await user.type(screen.getByLabelText("Country"), "USA");
    await user.click(screen.getByRole("button", { name: "Create Property" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit property Alpha Property" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Renamed Property");
    await user.click(screen.getByRole("button", { name: "Save Property" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete property Alpha Property" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("keeps the property editor open and shows a server error when save fails", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.method === "POST") {
        return new Response(JSON.stringify({ message: "Property name already exists." }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify(paged([property])), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { user } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Add property" }));
    await user.type(screen.getByLabelText("Name"), "Duplicate Property");
    await user.type(screen.getByLabelText("Address Line 1"), "3 Main Street");
    await user.type(screen.getByLabelText("City"), "Chicago");
    await user.type(screen.getByLabelText("State"), "IL");
    await user.type(screen.getByLabelText("ZIP / Postal"), "60601");
    await user.type(screen.getByLabelText("Country"), "USA");
    await user.click(screen.getByRole("button", { name: "Create Property" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Property name already exists.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("filters, creates, edits and deletes tenants", async () => {
    stubApi({ "/api/tenants": paged([tenant]) });
    const { user } = renderWithProviders(<TenantsPage />, { auth: authState("Admin") });

    expect(
      await screen.findByRole("button", { name: "Edit tenant Ada Lovelace" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter tenants" }));
    await user.type(screen.getByLabelText("Search (name or email)"), "Ada");
    await user.click(screen.getByRole("button", { name: "Search tenants" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Add tenant" }));
    await user.type(screen.getByLabelText("First Name"), "Grace");
    await user.type(screen.getByLabelText("Last Name"), "Hopper");
    await user.type(screen.getByLabelText("Email"), "grace@test.local");
    await user.click(screen.getByRole("button", { name: "Create Tenant" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit tenant Ada Lovelace" }));
    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "ada@renamed.local");
    await user.click(screen.getByRole("button", { name: "Save Tenant" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete tenant Ada Lovelace" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("filters, creates, edits and deletes units", async () => {
    stubApi({
      "/api/properties": paged([property]),
      "/api/leases": paged([lease]),
      "/api/units": paged([unit]),
    });
    const { user } = renderWithProviders(<UnitsPage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit unit 2A" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter units" }));
    await user.type(screen.getByLabelText("Property ID"), "1");
    await user.type(screen.getByLabelText("Unit number"), "2A");
    await user.click(screen.getByRole("button", { name: "Apply property filter" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Add unit" }));
    await user.type(screen.getByLabelText("Unit Number"), "3B");
    await user.click(screen.getByRole("button", { name: "Create Unit" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit unit 2A" }));
    await user.clear(screen.getByLabelText("Unit Number"));
    await user.type(screen.getByLabelText("Unit Number"), "2B");
    await user.click(screen.getByRole("button", { name: "Save Unit" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete unit 2A" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("filters, creates, edits and deletes leases", async () => {
    stubApi({
      "/api/leases": paged([lease]),
      "/api/tenants": paged([tenant]),
      "/api/units": paged([unit]),
    });
    const { user } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit lease 1" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter leases" }));
    await user.type(screen.getByLabelText("Unit ID"), "1");
    await user.type(screen.getByLabelText("Tenant ID"), "1");
    await user.selectOptions(screen.getByLabelText("Status"), "true");
    await user.type(screen.getByLabelText("Search"), "Ada");
    await user.click(screen.getByRole("button", { name: "Apply lease filters" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Add lease" }));
    await user.click(screen.getByRole("button", { name: "Create Lease" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit lease 1" }));
    await user.clear(screen.getByLabelText("Monthly Rent (USD)"));
    await user.type(screen.getByLabelText("Monthly Rent (USD)"), "4321");
    await user.click(screen.getByRole("button", { name: "Save Lease" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete lease 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("filters, records, edits and deletes payments", async () => {
    stubApi({
      "/api/payments/lease/1/total": 1250,
      "/api/payments/lease/1": paged([payment]),
      "/api/payments": paged([payment]),
      "/api/leases": paged([lease]),
    });
    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit payment 1" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter payments" }));
    await user.selectOptions(screen.getByLabelText("Lease"), "1");
    await user.type(screen.getByLabelText("Reference or notes"), "REF-1");
    await user.click(screen.getByRole("button", { name: "Load payments" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Add payment" }));
    await user.clear(screen.getByLabelText("Amount (USD)"));
    await user.type(screen.getByLabelText("Amount (USD)"), "450.25");
    await user.selectOptions(screen.getByLabelText("Method"), "2");
    await user.type(screen.getByLabelText("Reference (optional)"), "CARD-TEST");
    await user.click(screen.getByRole("button", { name: "Record Payment" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit payment 1" }));
    await user.clear(screen.getByLabelText("Amount (USD)"));
    await user.type(screen.getByLabelText("Amount (USD)"), "275.50");
    await user.click(screen.getByRole("button", { name: "Save Payment" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete payment 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("switches leases from the payments header without opening filters", async () => {
    const secondLease = { ...lease, id: 2, unitId: 2, tenantId: 2 };
    const firstPayment = { ...payment, id: 1, leaseId: 1, reference: "LEASE-ONE" };
    const secondPayment = { ...payment, id: 2, leaseId: 2, reference: "LEASE-TWO" };
    stubApi({
      "/api/payments/lease/1/total": 100,
      "/api/payments/lease/2/total": 200,
      "/api/payments/lease/1": paged([firstPayment]),
      "/api/payments/lease/2": paged([secondPayment]),
      "/api/payments": paged([firstPayment]),
      "/api/leases": paged([lease, secondLease]),
    });
    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/LEASE-ONE/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Switch lease"), "2");

    expect(await screen.findByText(/LEASE-TWO/)).toBeInTheDocument();
    expect(screen.queryByText(/LEASE-ONE/)).not.toBeInTheDocument();
    expect(screen.getByText("Payments for Lease #2")).toBeInTheDocument();
  });

  it("filters, creates, edits, updates and deletes maintenance requests", async () => {
    stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter maintenance requests" }));
    await user.type(screen.getByLabelText("Property ID"), "1");
    await user.type(screen.getByLabelText("Unit ID"), "1");
    await user.type(screen.getByLabelText("Title or description"), "Leak");
    await user.click(screen.getByRole("button", { name: "Apply maintenance filters" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Add request" }));
    await user.type(screen.getByLabelText("Title"), "Broken heater");
    await user.click(screen.getByRole("button", { name: "Create maintenance request" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit request 1" }));
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Fixed tap");
    await user.click(screen.getByRole("button", { name: "Save maintenance request" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Mark request 1 in progress" }));
    await user.click(screen.getByRole("button", { name: "Mark request 1 resolved" }));

    await user.click(screen.getByRole("button", { name: "Delete request 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("filters audit entries", async () => {
    stubApi({
      "/api/admin/audit": paged([
        {
          id: 1,
          actor: "admin",
          action: "Created",
          entityName: "Property",
          entityId: 1,
          details: "Alpha Property",
          atUtc: "2026-01-01T00:00:00Z",
        },
      ]),
    });
    const { user } = renderWithProviders(<AdminAuditPage />, { auth: authState("Admin") });

    expect(await screen.findByText("Created • Property #1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter audit entries" }));
    await user.type(screen.getByLabelText("Entity"), "Property");
    await user.type(screen.getByLabelText("Search"), "admin");
    await user.click(screen.getByRole("button", { name: "Apply audit filter" }));
    await dialogClosed();
  });
});

describe("list URL state and bulk actions", () => {
  it("syncs page, search and sort to the URL when filters are applied", async () => {
    stubApi({ "/api/properties": paged([property]) });
    const { user } = renderWithProviders(
      <>
        <PropertiesPage />
        <LocationProbe />
      </>,
      { auth: authState("Admin") },
    );

    expect(
      await screen.findByRole("button", { name: "Edit property Alpha Property" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter properties" }));
    await user.type(screen.getByLabelText("Search"), "Alpha");
    await user.selectOptions(screen.getByLabelText("Sort by"), "name");
    await user.click(screen.getByRole("button", { name: "Apply property filters" }));
    await dialogClosed();

    await waitFor(() => {
      const route = screen.getByTestId("route").textContent ?? "";
      expect(route).toContain("page=1");
      expect(route).toContain("search=Alpha");
      expect(route).toContain("sortBy=name");
    });
  });

  it("opens the matching editor from an edit deep link and clears the param on close", async () => {
    stubApi({ "/api/properties/1": property, "/api/properties": paged([property]) });
    const { user } = renderWithProviders(
      <>
        <PropertiesPage />
        <LocationProbe />
      </>,
      { auth: authState("Admin"), route: "/properties?edit=1" },
    );

    expect(await screen.findByRole("dialog", { name: "Edit property" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Alpha Property");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await dialogClosed();

    await waitFor(() => {
      expect(screen.getByTestId("route").textContent).not.toContain("edit=");
    });
  });

  it("bulk deletes selected rows and reports the count", async () => {
    const second = { ...property, id: 2, name: "Beta Property" };
    const fetchMock = stubApi({ "/api/properties": paged([property, second]) });
    const { user, store } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    expect(
      await screen.findByRole("button", { name: "Edit property Alpha Property" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select property Alpha Property" }));
    await user.click(screen.getByRole("checkbox", { name: "Select property Beta Property" }));
    await user.click(screen.getByRole("button", { name: "Delete selected" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      const deletes = fetchMock.mock.calls.filter(
        ([input]) => (input as Request).method === "DELETE",
      );
      expect(deletes).toHaveLength(2);
      expect(
        store.getState().toasts.some((toast) => toast.message === "2 properties deleted"),
      ).toBe(true);
      expect(
        screen.queryByRole("checkbox", { name: "Select property Alpha Property" }),
      ).not.toBeInTheDocument();
    });
  });

  it("marks selected maintenance requests in progress", async () => {
    const fetchMock = stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/maintenance/1": maintenance,
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const { user, store } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select request 1" }));
    await user.click(screen.getByRole("button", { name: "Mark selected in progress" }));

    await waitFor(() => {
      const update = fetchMock.mock.calls.find(
        ([input]) =>
          (input as Request).method === "PUT" && requestUrl(input).includes("/api/maintenance/1"),
      );
      expect(update).toBeDefined();
      expect(
        store.getState().toasts.some((toast) => toast.message === "1 request marked in progress"),
      ).toBe(true);
    });
  });

  it("toggles a lease inline with its current fields", async () => {
    const fetchMock = stubApi({
      "/api/leases": paged([lease]),
      "/api/tenants": paged([tenant]),
      "/api/units": paged([unit]),
    });
    const { user, store } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Deactivate lease 1" }));

    await waitFor(() => {
      expect(
        store
          .getState()
          .toasts.some((toast) => toast.message.toLowerCase() === "lease deactivated"),
      ).toBe(true);
    });

    const toggle = fetchMock.mock.calls.find(
      ([input]) =>
        (input as Request).method === "POST" &&
        requestUrl(input).includes("/api/leases/1/toggle-active"),
    );
    expect(toggle).toBeDefined();
  });

  it("toggles a future lease from its stored flag, not the computed window flag", async () => {
    // Regression: isActive is computed from the date window, so a future
    // lease that is stored-active reports isActive=false. The toggle (and
    // the badge) must read storedIsActive, otherwise the button re-sends
    // `true` forever and the badge never changes.
    const futureLease = {
      ...lease,
      startDateUtc: "2099-01-01T00:00:00Z",
      endDateUtc: "2099-12-31T00:00:00Z",
      isActive: false,
      storedIsActive: true,
    };
    let stored = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(raw, "http://localhost");
      const url = parsed.pathname + parsed.search;
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      if (url.startsWith("/api/leases/1/toggle-active")) {
        stored = false;
        return json({ ...futureLease, storedIsActive: stored });
      }
      if (url.startsWith("/api/leases"))
        return json(paged([{ ...futureLease, storedIsActive: stored }]));
      if (url.startsWith("/api/tenants")) return json(paged([tenant]));
      if (url.startsWith("/api/units")) return json(paged([unit]));
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { user, store } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    // Stored-active but not yet started: badge says Scheduled, not Inactive.
    expect(await screen.findByText("Scheduled")).toBeInTheDocument();
    expect(screen.queryByText("Active")).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Deactivate lease 1" }));

    await waitFor(() => {
      expect(
        store
          .getState()
          .toasts.some((toast) => toast.message.toLowerCase() === "lease deactivated"),
      ).toBe(true);
    });

    // The badge visibly changes after the toggle.
    expect(await screen.findByText("Inactive")).toBeInTheDocument();
    expect(screen.queryByText("Scheduled")).not.toBeInTheDocument();

    const toggle = fetchMock.mock.calls.find(
      ([input]) =>
        (input as Request).method === "POST" &&
        requestUrl(input).includes("/api/leases/1/toggle-active"),
    );
    expect(toggle).toBeDefined();
  });

  it("shows an expired badge for a stored-active lease past its end date", async () => {
    const expiredLease = {
      ...lease,
      startDateUtc: "2020-01-01T00:00:00Z",
      endDateUtc: "2020-12-31T00:00:00Z",
      isActive: false,
      storedIsActive: true,
    };
    stubApi({
      "/api/leases": paged([expiredLease]),
      "/api/tenants": paged([tenant]),
      "/api/units": paged([unit]),
    });
    renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    expect(await screen.findByText("Expired")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deactivate lease 1" })).toBeInTheDocument();
  });

  it("exports the current list as CSV", async () => {
    const fetchMock = stubApi({
      "/api/properties": paged([property]),
      "/exports/properties": "id,name\n1,Alpha Property",
    });
    const click = stubObjectUrls();
    const { user } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Export properties CSV" }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) =>
          requestUrl(input).startsWith("http://localhost/api/exports/properties?"),
        ),
      ).toBe(true);
    });
    click.mockRestore();
  });
});

describe("SortFields", () => {
  it("reports changes to both sort controls", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(
      <SortFields
        options={[{ value: "name", label: "Name" }]}
        value={{ sortBy: "name", sortDir: "desc" }}
        onChange={onChange}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Sort by"), "name");
    await user.selectOptions(screen.getByLabelText("Direction"), "asc");

    expect(onChange).toHaveBeenCalledWith({ sortBy: "name", sortDir: "asc" });
  });

  it("hides write controls from Staff on PropertiesPage", async () => {
    stubApi({
      "/api/properties": paged([
        {
          id: 1,
          name: "Alpha",
          addressLine1: "1 Main",
          city: "Austin",
          state: "TX",
          zip: "78701",
          country: "US",
        },
      ]),
    });

    renderWithProviders(<PropertiesPage />, { auth: authState("Staff") });

    expect(await screen.findByText(/Alpha/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit property Alpha" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("confirms bulk delete on TenantsPage before calling delete", async () => {
    const fetchMock = stubApi({
      "/api/tenants": paged([
        { id: 1, firstName: "Jane", lastName: "Doe", email: "jane@test.local" },
      ]),
    });

    const { user } = renderWithProviders(<TenantsPage />, { auth: authState("Admin") });

    await user.click(await screen.findByLabelText("Select tenant Jane Doe"));
    await user.click(screen.getByRole("button", { name: "Delete selected" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) => input instanceof Request && input.method === "DELETE"),
    ).toBe(false);

    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(
      fetchMock.mock.calls.some(([input]) => input instanceof Request && input.method === "DELETE"),
    ).toBe(true);
  });
});
