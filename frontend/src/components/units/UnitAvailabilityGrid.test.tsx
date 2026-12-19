import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import UnitAvailabilityGrid, { type UnitAvailabilityUnit } from "./UnitAvailabilityGrid";
import { renderWithProviders } from "../../test/utils";

const units: UnitAvailabilityUnit[] = [
  {
    id: 1,
    propertyId: 1,
    unitNumber: "2A",
    bedrooms: 2,
    bathrooms: 1,
    rent: 1250,
    sizeSqFt: 800,
    isOccupied: true,
  },
  {
    id: 2,
    propertyId: 1,
    unitNumber: "2B",
    bedrooms: 1,
    bathrooms: 1,
    rent: 1100,
    sizeSqFt: 600,
    isOccupied: false,
  },
  {
    id: 3,
    propertyId: 2,
    unitNumber: "3C",
    bedrooms: 3,
    bathrooms: 2,
    rent: 1800,
    sizeSqFt: 1200,
    isOccupied: false,
  },
  {
    id: 4,
    propertyId: 2,
    unitNumber: "3D",
    bedrooms: 2,
    bathrooms: 2,
    rent: 1700,
    sizeSqFt: 1000,
    isOccupied: false,
  },
];

const properties = [
  { id: 1, name: "Alpha" },
  { id: 2, name: "Beta" },
];

const leases = [
  { id: 10, unitId: 1, tenantId: 3, isActive: true },
  { id: 11, unitId: 2, tenantId: 4, isActive: false },
];

const tenants = [
  { id: 3, firstName: "Ada", lastName: "Lovelace" },
  { id: 4, firstName: "Inactive", lastName: "Tenant" },
];

const maintenanceUnitIds = new Set<number>([3]);

function renderGrid(props: Partial<ComponentProps<typeof UnitAvailabilityGrid>> = {}) {
  return renderWithProviders(
    <UnitAvailabilityGrid
      units={units}
      properties={properties}
      leases={leases}
      tenants={tenants}
      maintenanceUnitIds={maintenanceUnitIds}
      {...props}
    />,
  );
}

describe("UnitAvailabilityGrid", () => {
  it("groups unit tiles by property with status badges and occupant links", () => {
    renderGrid();

    const grid = screen.getByRole("region", { name: "Unit availability grid" });
    const alpha = within(grid).getByRole("region", { name: "Alpha" });
    const beta = within(grid).getByRole("region", { name: "Beta" });

    expect(within(alpha).getByText("2 units")).toBeInTheDocument();
    expect(within(beta).getByText("2 units")).toBeInTheDocument();

    const occupied = within(alpha).getByRole("article", {
      name: "Unit 1 - 2A, Occupied",
    });
    expect(occupied).toHaveTextContent("$1,250.00/mo");
    expect(within(occupied).getByText("Occupied")).toBeInTheDocument();
    expect(within(occupied).getByRole("link", { name: "Ada Lovelace" })).toHaveAttribute(
      "href",
      "/tenants/3",
    );
    expect(within(occupied).getByRole("link", { name: "Lease #10" })).toHaveAttribute(
      "href",
      "/leases?edit=10",
    );

    const vacant = within(alpha).getByRole("article", {
      name: "Unit 2 - 2B, Vacant",
    });
    expect(vacant).toHaveTextContent("No active tenant.");
    expect(within(vacant).getByText("Vacant")).toBeInTheDocument();
    expect(within(vacant).queryByRole("link")).not.toBeInTheDocument();

    const maintenance = within(beta).getByRole("article", {
      name: "Unit 3 - 3C, Maintenance",
    });
    expect(maintenance).toHaveTextContent("Unavailable while maintenance is open.");
    expect(within(maintenance).getByText("Maintenance")).toBeInTheDocument();

    const secondVacant = within(beta).getByRole("article", {
      name: "Unit 4 - 3D, Vacant",
    });
    expect(within(secondVacant).getByText("Vacant")).toBeInTheDocument();
  });

  it("derives occupancy from an active lease and falls back for unknown properties", () => {
    renderGrid({
      units: [
        {
          id: 8,
          propertyId: 99,
          unitNumber: "8Z",
          bedrooms: 1,
          bathrooms: 1,
          rent: 950,
          sizeSqFt: 500,
          isOccupied: false,
        },
      ],
      leases: [{ id: 12, unitId: 8, tenantId: 5, isActive: true }],
      tenants: [],
      properties: [],
      maintenanceUnitIds: new Set(),
    });

    const unknownProperty = screen.getByRole("region", { name: "Property #99" });
    const occupied = within(unknownProperty).getByRole("article", {
      name: "Unit 8 - 8Z, Occupied",
    });
    expect(within(occupied).getByRole("link", { name: "Tenant #5" })).toHaveAttribute(
      "href",
      "/tenants/5",
    );
    expect(within(occupied).getByRole("link", { name: "Lease #12" })).toHaveAttribute(
      "href",
      "/leases?edit=12",
    );
  });

  it("invokes click-to-edit from the unit button and tile when editing is allowed", async () => {
    const onEdit = vi.fn();
    const { user } = renderGrid({ canEdit: true, onEdit });

    const occupied = screen.getByRole("article", { name: "Unit 1 - 2A, Occupied" });
    await user.click(within(occupied).getByRole("button", { name: "Edit Unit #1 - 2A" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 }));

    await user.click(occupied);
    expect(onEdit).toHaveBeenCalledTimes(2);
    expect(onEdit).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 }));
  });

  it("does not expose edit affordances without management permission", async () => {
    const onEdit = vi.fn();
    const { user } = renderGrid({ canEdit: false, onEdit });

    const occupied = screen.getByRole("article", { name: "Unit 1 - 2A, Occupied" });
    expect(within(occupied).queryByRole("button", { name: /Edit Unit/ })).not.toBeInTheDocument();
    await user.click(occupied);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("renders loading, error, and empty states", async () => {
    const onRetry = vi.fn();
    const onAdd = vi.fn();
    const first = renderGrid({
      units: [],
      isLoading: true,
      onRetry,
      onAdd,
    });
    expect(screen.getByText("Loading unit availability.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Unit availability grid" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    first.unmount();

    const second = renderGrid({
      units: [],
      isError: true,
      onRetry,
      onAdd,
      errorMessage: "Units could not be loaded.",
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Units could not be loaded.");
    await second.user.click(screen.getByRole("button", { name: "Retry loading" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    second.unmount();

    const third = renderGrid({
      units: [],
      onAdd,
      emptyDescription: "Add a property unit to see it here.",
    });
    expect(screen.getByText("No units found")).toBeInTheDocument();
    expect(screen.getByText("Add a property unit to see it here.")).toBeInTheDocument();
    await third.user.click(screen.getByRole("button", { name: "Add your first unit" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    third.unmount();

    renderGrid({ isLoading: true });
    expect(screen.getByText("Loading unit availability.")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });
});
