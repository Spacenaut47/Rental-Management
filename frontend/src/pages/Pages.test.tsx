/// <reference types="node" />
import { afterEach, describe, expect, it, vi } from "vitest";
import { File as NodeFile } from "node:buffer";
import userEvent from "@testing-library/user-event";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { paged, postRequestBody, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import SortFields from "../components/ui/SortFields";
import AdminAuditPage from "./AdminAuditPage";
import LeasesPage from "./LeasesPage";
import MaintenancePage from "./MaintenancePage";
import PaymentsPage from "./PaymentsPage";
import PropertiesPage from "./PropertiesPage";
import TenantsPage from "./TenantsPage";
import UnitsPage from "./UnitsPage";

type TestUser = ReturnType<typeof userEvent.setup>;

async function dialogClosed() {
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
}

async function selectFilter(user: TestUser, label: string, optionName: string) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: optionName }));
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

const pngPhoto = (name = "photo.png") =>
  new NodeFile([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, {
    type: "image/png",
  }) as unknown as File;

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

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Alpha");
    expect(await screen.findByText("Search: Alpha")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    await waitFor(() => {
      expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
      expect(screen.queryByText("Search: Alpha")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Add property" }));
    expect(await screen.findByRole("dialog", { name: "Create property" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "New Property");
    await user.type(screen.getByLabelText("Address Line 1"), "2 Main Street");
    await user.type(screen.getByLabelText("City"), "Chicago");
    await user.type(screen.getByLabelText("State"), "IL");
    await user.type(screen.getByLabelText("ZIP / Postal"), "60601");
    await user.type(screen.getByLabelText("Country"), "USA");
    await user.click(screen.getByRole("button", { name: "Create Property" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit property Alpha Property" }));
    expect(await screen.findByRole("dialog", { name: "Edit property" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Renamed Property");
    await user.click(screen.getByRole("button", { name: "Save Property" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete property Alpha Property" }));
    expect(await screen.findByRole("alertdialog", { name: "Delete property" })).toBeInTheDocument();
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
    expect(await screen.findByRole("dialog", { name: "Create property" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "Duplicate Property");
    await user.type(screen.getByLabelText("Address Line 1"), "3 Main Street");
    await user.type(screen.getByLabelText("City"), "Chicago");
    await user.type(screen.getByLabelText("State"), "IL");
    await user.type(screen.getByLabelText("ZIP / Postal"), "60601");
    await user.type(screen.getByLabelText("Country"), "USA");
    await user.click(screen.getByRole("button", { name: "Create Property" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Property name already exists.");
    expect(screen.getByRole("dialog", { name: "Create property" })).toBeInTheDocument();
  });

  it("filters, creates, edits and deletes tenants", async () => {
    stubApi({ "/api/tenants": paged([tenant]) });
    const { user } = renderWithProviders(<TenantsPage />, { auth: authState("Admin") });

    expect(
      await screen.findByRole("button", { name: "Edit tenant Ada Lovelace" }),
    ).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Ada");
    expect(await screen.findByText("Search: Ada")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add tenant" }));
    expect(await screen.findByRole("dialog", { name: "Create tenant" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("First Name"), "Grace");
    await user.type(screen.getByLabelText("Last Name"), "Hopper");
    await user.type(screen.getByLabelText("Email"), "grace@test.local");
    await user.click(screen.getByRole("button", { name: "Create Tenant" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit tenant Ada Lovelace" }));
    expect(await screen.findByRole("dialog", { name: "Edit tenant" })).toBeInTheDocument();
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

    await selectFilter(user, "Property", "#1 — Alpha Property");
    await user.type(screen.getByRole("searchbox", { name: "Search" }), "2A");
    expect(screen.getByText("Property: #1 — Alpha Property")).toBeInTheDocument();
    expect(await screen.findByText("Search: 2A")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add unit" }));
    expect(await screen.findByRole("dialog", { name: "Create unit" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Unit Number"), "3B");
    await user.click(screen.getByRole("button", { name: "Create Unit" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit unit 2A" }));
    expect(await screen.findByRole("dialog", { name: "Edit unit" })).toBeInTheDocument();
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

    await selectFilter(user, "Unit", "#1 — 2A");
    await selectFilter(user, "Tenant", "Ada Lovelace");
    await selectFilter(user, "Status", "Active");
    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Ada");
    expect(screen.getByText("Unit: #1 — 2A")).toBeInTheDocument();
    expect(screen.getByText("Tenant: Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Status: Active")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add lease" }));
    expect(await screen.findByRole("dialog", { name: "Create lease" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create Lease" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit lease 1" }));
    expect(await screen.findByRole("dialog", { name: "Edit lease" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Monthly Rent (USD)"));
    await user.type(screen.getByLabelText("Monthly Rent (USD)"), "4321");
    await user.click(screen.getByRole("button", { name: "Save Lease" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete lease 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("filters, records, edits and deletes payments", async () => {
    const fetchMock = stubApi({
      "/api/payments/lease/1/total": 1250,
      "/api/payments/lease/1": paged([payment]),
      "/api/payments": paged([payment]),
      "/api/leases": paged([lease]),
    });
    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit payment 1" })).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "REF-1");
    expect(await screen.findByText("Search: REF-1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add payment" }));
    expect(await screen.findByRole("dialog", { name: "Record payment" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Amount (USD)"));
    await user.type(screen.getByLabelText("Amount (USD)"), "450.25");
    await user.selectOptions(screen.getByLabelText("Method"), "2");
    await user.type(screen.getByLabelText("Reference (optional)"), "CARD-TEST");
    await user.click(screen.getByRole("button", { name: "Record Payment" }));
    await dialogClosed();
    expect(await postRequestBody(fetchMock)).not.toHaveProperty("paidOnUtc");

    await user.click(screen.getByRole("button", { name: "Add payment" }));
    expect(await screen.findByRole("dialog", { name: "Record payment" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Paid on"), { target: { value: "2026-01-15" } });
    await user.click(screen.getByRole("button", { name: "Record Payment" }));
    await dialogClosed();
    expect(await postRequestBody(fetchMock)).toMatchObject({
      paidOnUtc: "2026-01-15T00:00:00Z",
    });

    await user.click(screen.getByRole("button", { name: "Edit payment 1" }));
    expect(await screen.findByRole("dialog", { name: "Edit payment" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Amount (USD)"));
    await user.type(screen.getByLabelText("Amount (USD)"), "275.50");
    await user.click(screen.getByRole("button", { name: "Save Payment" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete payment 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("opens a printable payment receipt for a payment", async () => {
    const enrichedPayment = {
      ...payment,
      code: "PAY-001",
      leaseCode: "LSE-001",
      propertyId: property.id,
      propertyName: property.name,
      unitNumber: unit.unitNumber,
      tenantName: `${tenant.firstName} ${tenant.lastName}`,
      tenantEmail: tenant.email,
    };
    stubApi({
      "/api/payments/lease/1/total": 1250,
      "/api/payments/lease/1": paged([enrichedPayment]),
      "/api/payments": paged([enrichedPayment]),
      "/api/leases": paged([lease]),
    });
    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Staff") });

    await user.click(await screen.findByRole("button", { name: "View Receipt" }));
    const dialog = await screen.findByRole("dialog", { name: "Payment Receipt" });
    expect(within(dialog).getByText("REC-1")).toBeInTheDocument();
    expect(within(dialog).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(within(dialog).getByText("ada@test.local")).toBeInTheDocument();
    expect(within(dialog).getByText("Alpha Property · Unit 2A")).toBeInTheDocument();
    expect(within(dialog).getByText("$1,250.00")).toBeInTheDocument();
    expect(within(dialog).getByText("Bank transfer")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Print Receipt" })).toBeInTheDocument();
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

    await selectFilter(user, "Property", "#1 — Alpha Property");
    await selectFilter(user, "Unit", "#1 — 2A");
    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Leak");
    expect(screen.getByText("Property: #1 — Alpha Property")).toBeInTheDocument();
    expect(screen.getByText("Unit: #1 — 2A")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add request" }));
    expect(
      await screen.findByRole("dialog", { name: "Create maintenance request" }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Title"), "Broken heater");
    await user.click(screen.getByRole("button", { name: "Create maintenance request" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit request 1" }));
    expect(
      await screen.findByRole("dialog", { name: "Edit maintenance request" }),
    ).toBeInTheDocument();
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

  it("toggles maintenance views, keeps active filters, and persists the choice", async () => {
    const fetchMock = stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const { user, unmount } = renderWithProviders(<MaintenancePage />, {
      auth: authState("Admin"),
      route: "/maintenance?propertyId=1&unitId=1&search=Leak",
    });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByText("Property: #1 — Alpha Property")).toBeInTheDocument();
    expect(await screen.findByText("Unit: #1 — 2A")).toBeInTheDocument();
    expect(screen.getByText("Search: Leak")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("Leak");

    await user.click(screen.getByRole("radio", { name: "Board" }));

    expect(await screen.findByRole("region", { name: "Maintenance board" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Maintenance requests" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Board" })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("rm_maintenance_view")).toBe("board");
    expect(screen.getByText("Search: Leak")).toBeInTheDocument();
    expect(screen.getByText("Property: #1 — Alpha Property")).toBeInTheDocument();
    expect(screen.getByText("Unit: #1 — 2A")).toBeInTheDocument();

    const open = screen.getByRole("region", { name: "Open column" });
    expect(
      within(open).getByRole("article", { name: "Request #1: Leaking tap" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      const listRequest = [...fetchMock.mock.calls]
        .reverse()
        .map(([input]) => requestUrl(input))
        .find((url) => url.includes("/api/maintenance?"));
      expect(listRequest).toBeDefined();
      const query = new URL(listRequest ?? "").searchParams;
      expect(query.get("search")).toBe("Leak");
      expect(query.get("propertyId")).toBe("1");
      expect(query.get("unitId")).toBe("1");
    });

    unmount();
    renderWithProviders(<MaintenancePage />, {
      auth: authState("Admin"),
      route: "/maintenance",
    });
    expect(await screen.findByRole("region", { name: "Maintenance board" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Board" })).toHaveAttribute("aria-checked", "true");
  });

  it("shows request photos in the board details sheet without opening the editor", async () => {
    stubObjectUrls();
    const attachment = {
      id: 3,
      maintenanceRequestId: 1,
      fileName: "leak.png",
      contentType: "image/png",
      sizeBytes: 2048,
      uploadedBy: "tenant",
      createdAtUtc: "2026-03-01T00:00:00Z",
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(requestUrl(input), "http://localhost").pathname;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (path === "/api/maintenance/1/attachments") return json([attachment]);
      if (path === "/api/maintenance/1/attachments/3") {
        return new Response(
          new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }),
          {
            status: 200,
            headers: { "Content-Type": "image/png" },
          },
        );
      }
      if (path.startsWith("/api/maintenance")) return json(paged([maintenance]));
      if (path.startsWith("/api/properties")) return json(paged([property]));
      if (path.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    await user.click(screen.getByRole("radio", { name: "Board" }));
    const open = await screen.findByRole("region", { name: "Open column" });
    await user.click(within(open).getByRole("button", { name: "Inspect request 1: Leaking tap" }));

    const sheet = await screen.findByRole("dialog", { name: /Request #1 . Leaking tap/ });
    expect(await within(sheet).findByText("leak.png")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(sheet).getByRole("button", { name: "View photo leak.png" })).toBeEnabled(),
    );
    // The board sheet is read-only; upload and delete stay in the editor sheet.
    expect(within(sheet).queryByText("choose a file")).not.toBeInTheDocument();
    expect(
      within(sheet).queryByRole("button", { name: "Delete photo leak.png" }),
    ).not.toBeInTheDocument();
  });

  it("falls back to the list view and still toggles when web storage is unavailable", async () => {
    stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    try {
      const { user } = renderWithProviders(<MaintenancePage />, {
        auth: authState("Admin"),
      });
      expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true");

      await user.click(screen.getByRole("radio", { name: "Board" }));
      expect(await screen.findByRole("region", { name: "Maintenance board" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Board" })).toHaveAttribute("aria-checked", "true");
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it("moves maintenance requests from the board and refreshes the cached list", async () => {
    const mutable = { ...maintenance };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const raw = requestUrl(input);
      const parsed = new URL(raw, "http://localhost");
      const url = parsed.pathname + parsed.search;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (url.startsWith("/api/maintenance/1") && request.method === "PUT") {
        const body = (await request.clone().json()) as { status: number };
        mutable.status = body.status;
        return json(mutable);
      }
      if (url.startsWith("/api/maintenance")) return json(paged([{ ...mutable }]));
      if (url.startsWith("/api/properties")) return json(paged([property]));
      if (url.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user, store } = renderWithProviders(<MaintenancePage />, {
      auth: authState("Admin"),
    });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Board" }));

    const open = await screen.findByRole("region", { name: "Open column" });
    const card = within(open).getByRole("article", { name: "Request #1: Leaking tap" });
    await user.click(
      within(card).getByRole("button", { name: "Move to another status for request 1" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Move to Resolved" }));

    const resolved = screen.getByRole("region", { name: "Resolved column" });
    await waitFor(() => {
      expect(
        within(resolved).getByRole("article", { name: "Request #1: Leaking tap" }),
      ).toBeInTheDocument();
    });

    await waitFor(() => {
      const put = fetchMock.mock.calls.find(([input]) => {
        const request = input as Request;
        return request.method === "PUT" && requestUrl(input).includes("/api/maintenance/1");
      });
      expect(put).toBeDefined();
    });
    expect(
      store
        .getState()
        .toasts.some(
          (toast) => toast.kind === "success" && toast.message === "Request status updated",
        ),
    ).toBe(true);

    await waitFor(() => {
      const listRequests = fetchMock.mock.calls.filter(([input]) => {
        const request = input as Request;
        return request.method === "GET" && requestUrl(input).includes("/api/maintenance?");
      });
      expect(listRequests.length).toBeGreaterThanOrEqual(2);
    });

    await user.click(screen.getByRole("radio", { name: "List" }));
    const table = await screen.findByRole("table", { name: "Maintenance requests" });
    expect(within(table).getAllByText("Resolved").length).toBeGreaterThan(0);
  });

  it("lets Staff open a read-only photos sheet and manage attachments", async () => {
    stubObjectUrls();
    let attachmentList = [
      {
        id: 3,
        maintenanceRequestId: 1,
        fileName: "leak.png",
        contentType: "image/png",
        sizeBytes: 2048,
        uploadedBy: "admin",
        createdAtUtc: "2026-03-01T00:00:00Z",
      },
    ];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const path = new URL(requestUrl(input), "http://localhost").pathname;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      const blob = () =>
        new Response(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });

      if (path === "/api/maintenance/1/attachments" && request.method === "POST") {
        const created = {
          id: 4,
          maintenanceRequestId: 1,
          fileName: "new.png",
          contentType: "image/png",
          sizeBytes: 4,
          uploadedBy: "staff",
          createdAtUtc: "2026-03-02T00:00:00Z",
        };
        attachmentList = [...attachmentList, created];
        return json(created, 201);
      }
      if (path === "/api/maintenance/1/attachments/3" && request.method === "DELETE") {
        attachmentList = attachmentList.filter((item) => item.id !== 3);
        return new Response(null, { status: 204 });
      }
      if (path.startsWith("/api/maintenance/1/attachments/") && request.method === "GET") {
        return blob();
      }
      if (path === "/api/maintenance/1/attachments" && request.method === "GET") {
        return json(attachmentList);
      }
      if (path.startsWith("/api/maintenance")) return json(paged([maintenance]));
      if (path.startsWith("/api/properties")) return json(paged([property]));
      if (path.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Staff") });

    const photosButton = await screen.findByRole("button", {
      name: "View photos for request 1",
    });
    expect(screen.queryByRole("button", { name: "Edit request 1" })).not.toBeInTheDocument();
    await user.click(photosButton);

    const dialog = await screen.findByRole("dialog", { name: "Maintenance request photos" });
    expect(
      within(dialog).getByText("View and manage photos attached to this request."),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Title")).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Save maintenance request" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog)
        .getAllByRole("button", { name: "Close" })
        .some((button) => button.textContent === "Close"),
    ).toBe(true);
    expect(await within(dialog).findByText("leak.png")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "View photo leak.png" })).toBeEnabled(),
    );

    fireEvent.change(within(dialog).getByLabelText("choose a file"), {
      target: { files: [pngPhoto("new.png")] },
    });
    expect(await within(dialog).findByText("new.png")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Delete photo leak.png" }));
    await waitFor(() =>
      expect(
        within(dialog).queryByRole("button", { name: "View photo leak.png" }),
      ).not.toBeInTheDocument(),
    );
    expect(within(dialog).getByText("new.png")).toBeInTheDocument();
  });

  it("shows a loading state instead of the previous request's photos while switching requests", async () => {
    stubObjectUrls();
    let resolveSecond: ((response: Response) => void) | undefined;
    const firstAttachment = {
      id: 3,
      maintenanceRequestId: 1,
      fileName: "first.png",
      contentType: "image/png",
      sizeBytes: 2048,
      uploadedBy: "admin",
      createdAtUtc: "2026-03-01T00:00:00Z",
    };
    const secondAttachment = {
      id: 4,
      maintenanceRequestId: 2,
      fileName: "second.png",
      contentType: "image/png",
      sizeBytes: 2048,
      uploadedBy: "admin",
      createdAtUtc: "2026-03-02T00:00:00Z",
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const path = new URL(requestUrl(input), "http://localhost").pathname;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (path === "/api/maintenance/1/attachments") return json([firstAttachment]);
      if (path === "/api/maintenance/2/attachments") {
        return new Promise<Response>((resolve) => {
          resolveSecond = resolve;
        });
      }
      if (path.includes("/attachments/") && request.method === "GET") {
        return new Response(
          new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }),
          { status: 200, headers: { "Content-Type": "image/png" } },
        );
      }
      if (path.startsWith("/api/maintenance")) {
        return json(paged([maintenance, { ...maintenance, id: 2, title: "Broken heater" }]));
      }
      if (path.startsWith("/api/properties")) return json(paged([property]));
      if (path.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit request 1" }));
    const firstDialog = await screen.findByRole("dialog", { name: "Edit maintenance request" });
    expect(await within(firstDialog).findByText("first.png")).toBeInTheDocument();
    await user.click(within(firstDialog).getByRole("button", { name: "Cancel" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit request 2" }));
    const secondDialog = await screen.findByRole("dialog", { name: "Edit maintenance request" });
    expect(within(secondDialog).getByText("Loading photos…")).toBeInTheDocument();
    expect(within(secondDialog).queryByText("first.png")).not.toBeInTheDocument();

    expect(resolveSecond).toBeDefined();
    resolveSecond?.(
      new Response(JSON.stringify([secondAttachment]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await within(secondDialog).findByText("second.png")).toBeInTheDocument();
    expect(within(secondDialog).queryByText("first.png")).not.toBeInTheDocument();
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

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Alpha");
    expect(await screen.findByText("Search: Alpha")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Name" }));

    await waitFor(() => {
      const route = screen.getByTestId("route").textContent ?? "";
      expect(route).toContain("page=1");
      expect(route).toContain("search=Alpha");
      expect(route).toContain("sortBy=name");
      expect(route).toContain("sortDir=asc");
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

    const table = screen.getByRole("table", { name: "Leases" });

    // Stored-active but not yet started: badge says Scheduled, not Inactive.
    expect(await within(table).findByText("Scheduled")).toBeInTheDocument();
    expect(within(table).queryByText("Active")).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Deactivate lease 1" }));

    await waitFor(() => {
      expect(
        store
          .getState()
          .toasts.some((toast) => toast.message.toLowerCase() === "lease deactivated"),
      ).toBe(true);
    });

    // The badge visibly changes after the toggle.
    expect(await within(table).findByText("Inactive")).toBeInTheDocument();
    expect(within(table).queryByText("Scheduled")).not.toBeInTheDocument();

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

    expect(await screen.findByRole("alertdialog", { name: "Delete tenant" })).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) => input instanceof Request && input.method === "DELETE"),
    ).toBe(false);

    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([input]) => input instanceof Request && input.method === "DELETE",
        ),
      ).toBe(true),
    );
  });
});

describe("enriched entity codes and display fallbacks", () => {
  it("renders enriched unit code and propertyName when properties list is empty", async () => {
    stubApi({
      "/api/units": paged([{ ...unit, code: "UNT-001", propertyName: "Alpha Property" }]),
      "/api/properties": paged([]),
    });

    renderWithProviders(<UnitsPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/UNT-001/)).toBeInTheDocument();
    expect(screen.getByText(/Alpha Property/)).toBeInTheDocument();
  });

  it("renders enriched lease codes/links and plain-text fallbacks when lookup lists are empty", async () => {
    stubApi({
      "/api/leases": paged([
        {
          ...lease,
          code: "LSE-001",
          propertyId: 1,
          propertyName: "Alpha Property",
          unitNumber: "2A",
          tenantName: "Ada Lovelace",
        },
        {
          ...lease,
          id: 2,
          unitId: 99,
          tenantId: 99,
        },
      ]),
      "/api/units": paged([]),
      "/api/tenants": paged([]),
    });

    renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/LSE-001/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByText(/Unit #99/)).toBeInTheDocument();
  });

  it("renders enriched maintenance codes/labels and fallbacks when lookup lists are empty", async () => {
    stubApi({
      "/api/maintenance": paged([
        {
          ...maintenance,
          code: "MNT-001",
          propertyName: "Alpha Property",
          unitNumber: "2A",
        },
        {
          ...maintenance,
          id: 2,
          unitId: undefined,
          title: "Broken gate",
        },
      ]),
      "/api/properties": paged([]),
      "/api/units": paged([]),
    });

    renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByText(/MNT-001/)).toBeInTheDocument();
    expect(screen.getByText(/Alpha Property/)).toBeInTheDocument();
    expect(screen.getByText(/Unit 2A/)).toBeInTheDocument();
    expect(screen.getByText(/Property #1/)).toBeInTheDocument();
  });

  it("renders enriched and unenriched payments and opens fallback receipt", async () => {
    stubApi({
      "/api/leases": paged([lease]),
      "/api/payments/lease/1/total": 2500,
      "/api/payments/lease/1": paged([
        {
          ...payment,
          code: "PAY-001",
          propertyId: 1,
          propertyName: "Alpha Property",
          unitNumber: "2A",
          tenantName: "Ada Lovelace",
          tenantEmail: "ada@test.local",
        },
        {
          ...payment,
          id: 2,
        },
      ]),
    });

    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/PAY-001/)).toBeInTheDocument();
    expect(screen.getByText(/Payment #2/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /receipt/i })[1]);
    expect(await screen.findByRole("dialog", { name: /Payment receipt/i })).toBeInTheDocument();
  });
});
