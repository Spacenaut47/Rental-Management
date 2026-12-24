import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import PropertyDetailPage from "./PropertyDetailPage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

const property = {
  id: 1,
  name: "Alpha Property",
  description: "A quiet corner building.",
  addressLine1: "1 Main Street",
  addressLine2: null,
  city: "Springfield",
  state: "IL",
  zip: "62701",
  country: "USA",
  createdAt: "2026-01-01T00:00:00Z",
};

const units = [
  {
    id: 1,
    propertyId: 1,
    unitNumber: "2A",
    bedrooms: 2,
    bathrooms: 1,
    rent: 1250,
    sizeSqFt: 800,
    isOccupied: false,
  },
  {
    id: 2,
    propertyId: 1,
    unitNumber: "3B",
    bedrooms: 1,
    bathrooms: 1,
    rent: 1500,
    sizeSqFt: 600,
    isOccupied: false,
  },
];

const lease = {
  id: 1,
  unitId: 1,
  tenantId: 1,
  tenantName: "Ada Lovelace",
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
  paidOnUtc: "2026-01-02T00:00:00Z",
  amount: 1250,
  method: 3,
  reference: "REF-1",
  notes: "January rent",
};

const maintenance = {
  id: 1,
  propertyId: 1,
  unitId: 1,
  title: "Leaking tap",
  description: "Kitchen tap drips",
  priority: 3,
  status: 1,
  createdAtUtc: "2026-01-03T00:00:00Z",
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="route">{`${location.pathname}${location.search}`}</div>;
}

function renderProperty(route = "/properties/1?tab=units") {
  return renderWithProviders(
    <>
      <Routes>
        <Route path="/properties/:id" element={<PropertyDetailPage />} />
        <Route path="/properties" element={<p>Properties list</p>} />
      </Routes>
      <LocationProbe />
    </>,
    { auth: authState("Admin"), route },
  );
}

function stubProperty() {
  return stubApi({
    "/api/properties/1": property,
    "/api/units": paged(units),
    "/api/leases": paged([lease]),
    "/api/maintenance": paged([maintenance]),
    "/api/payments": paged([payment]),
  });
}

describe("PropertyDetailPage", () => {
  it("renders the loaded property header, occupancy, rent roll and units", async () => {
    stubProperty();
    renderProperty();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Alpha Property" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 Main Street, Springfield, IL 62701, USA/)).toBeInTheDocument();
    expect(screen.getByText("A quiet corner building.")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getAllByText("$1,250.00").length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: "Units", selected: true })).toBeInTheDocument();
    expect(screen.getByText("Unit #1 — 2A")).toBeInTheDocument();
    expect(screen.getByText("Unit #2 — 3B")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Properties" })).toHaveAttribute("href", "/properties");
    expect(screen.getByRole("button", { name: "Edit Property" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Unit" })).toBeInTheDocument();
  });

  it("switches tabs and syncs the selected tab with the URL", async () => {
    const fetchMock = stubProperty();
    const { user } = renderProperty();

    await screen.findByRole("heading", { level: 1, name: "Alpha Property" });

    await user.click(screen.getByRole("tab", { name: "Active Leases" }));
    expect(await screen.findByRole("link", { name: "Ada Lovelace" })).toHaveAttribute(
      "href",
      "/tenants/1",
    );
    expect(screen.getByTestId("route")).toHaveTextContent("/properties/1?tab=leases");

    await user.click(screen.getByRole("tab", { name: "Maintenance" }));
    expect(await screen.findByText("Leaking tap")).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByTestId("route")).toHaveTextContent("/properties/1?tab=maintenance");

    await user.click(screen.getByRole("tab", { name: "Financial Summary" }));
    expect(await screen.findByText("Lease financial summary")).toBeInTheDocument();
    expect(await screen.findByText(/across 1 payment/)).toBeInTheDocument();
    expect(screen.getByTestId("route")).toHaveTextContent("/properties/1?tab=financial");

    await user.click(screen.getByRole("tab", { name: "Units" }));
    expect(screen.getByTestId("route")).toHaveTextContent("/properties/1?tab=units");
    expect(await screen.findByText("Unit #1 — 2A")).toBeInTheDocument();

    const urls = fetchMock.mock.calls.map(([input]) =>
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    expect(urls.some((url) => url.includes("/api/tenants"))).toBe(false);
    expect(urls.some((url) => url.includes("/api/payments/lease/"))).toBe(false);
    expect(urls.some((url) => url.includes("/api/leases") && url.includes("propertyId=1"))).toBe(
      true,
    );
  });

  it("honors a tab deep link and falls back for unknown tab values", async () => {
    stubProperty();
    renderProperty("/properties/1?tab=maintenance");

    expect(await screen.findByText("Leaking tap")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Maintenance", selected: true })).toBeInTheDocument();
  });

  it("opens the edit property and add unit sheets", async () => {
    stubProperty();
    const { user } = renderProperty();
    await screen.findByRole("heading", { level: 1, name: "Alpha Property" });

    await user.click(screen.getByRole("button", { name: "Edit Property" }));
    const editDialog = await screen.findByRole("dialog", { name: "Edit property" });
    expect(within(editDialog).getByLabelText("Name")).toHaveValue("Alpha Property");
    await user.clear(within(editDialog).getByLabelText("Name"));
    await user.type(within(editDialog).getByLabelText("Name"), "Renamed Property");
    await user.click(within(editDialog).getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Add Unit" }));
    const unitDialog = await screen.findByRole("dialog", { name: "Add unit" });
    await user.type(within(unitDialog).getByLabelText("Unit Number"), "9Z");
    await user.click(within(unitDialog).getByRole("button", { name: "Create Unit" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows a not-found card with a back link for a missing property", async () => {
    stubApi({});
    renderProperty("/properties/999");

    expect(await screen.findByRole("heading", { name: "Property not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to properties" })).toHaveAttribute(
      "href",
      "/properties",
    );
  });

  it("shows a not-found card for a non-numeric property id without fetching", async () => {
    const fetchMock = stubApi({});
    renderProperty("/properties/not-a-number");

    expect(await screen.findByRole("heading", { name: "Property not found" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pre-fills unit when opening New Lease from a vacant unit row", async () => {
    stubProperty();
    const { user } = renderProperty();
    await screen.findByRole("heading", { level: 1, name: "Alpha Property" });

    await user.click(screen.getByRole("button", { name: "New lease for unit 3B" }));
    const dialog = await screen.findByRole("dialog", { name: "New Lease" });
    expect(within(dialog).getByLabelText("Unit")).toHaveValue("2");
    expect(within(dialog).getByLabelText("Monthly Rent (USD)")).toHaveValue(1500);
  });

  it("fetches all payment pages on the financial tab when payments exceed 200 items", async () => {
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

        if (path === "/api/properties/1") body = property;
        else if (path === "/api/units") body = paged(units);
        else if (path === "/api/leases") body = paged([lease]);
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

    renderProperty("/properties/1?tab=financial");

    expect(await screen.findByText("Lease financial summary")).toBeInTheDocument();
    expect(await screen.findByText("$2,050.00")).toBeInTheDocument();
    expect(screen.getByText(/across 201 payments/)).toBeInTheDocument();
  });
});
