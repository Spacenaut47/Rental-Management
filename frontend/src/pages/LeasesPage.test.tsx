import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import LeasesPage from "./LeasesPage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

const unit = {
  id: 11,
  propertyId: 1,
  unitNumber: "1A",
  bedrooms: 2,
  bathrooms: 1,
  rent: 1200,
  sizeSqFt: 800,
  isOccupied: true,
};

const tenant = {
  id: 3,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@test.local",
  createdAt: "2026-01-01T00:00:00Z",
};

const lease = {
  id: 7,
  unitId: unit.id,
  tenantId: tenant.id,
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1200,
  securityDeposit: 600,
  isActive: true,
  storedIsActive: true,
  createdAtUtc: "2026-01-01T00:00:00Z",
};

function stubLeasesPage() {
  return stubApi({
    "/api/leases": paged([lease]),
    "/api/tenants": paged([tenant]),
    "/api/units": paged([unit]),
    "/api/documents": paged([]),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LeasesPage renewal action", () => {
  it("launches the renewal wizard from a Manager row action", async () => {
    stubLeasesPage();
    const { user } = renderWithProviders(<LeasesPage />, {
      auth: authState("Manager"),
    });

    const renew = await screen.findByRole("button", { name: "Renew lease 7" });
    await user.click(renew);

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    expect(within(dialog).getByRole("heading", { name: "Term & Dates" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Next term start date")).toHaveValue("2026-12-31");
    expect(within(dialog).getByLabelText("Next term end date")).toHaveValue("2027-12-30");
  });

  it("hides the renewal action from Staff", async () => {
    stubLeasesPage();
    renderWithProviders(<LeasesPage />, { auth: authState("Staff") });

    expect(await screen.findByRole("table", { name: "Leases" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Renew lease 7" })).not.toBeInTheDocument();
  });
});
