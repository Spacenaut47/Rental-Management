import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import PropertyCardGrid from "./PropertyCardGrid";
import { authState, renderWithProviders } from "../../test/utils";
import { property } from "../../pages/pagesTestFixtures";

describe("PropertyCardGrid", () => {
  it("renders loading, error, and empty states", () => {
    const onRetry = vi.fn();
    const onEmptyAction = vi.fn();
    const { rerender } = renderWithProviders(
      <PropertyCardGrid
        properties={[]}
        units={[]}
        canManage
        canDelete
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        isLoading
        isError={false}
        onRetry={onRetry}
        emptyTitle="No properties"
        emptyDescription="Add one"
      />,
      { auth: authState("Admin") },
    );
    expect(screen.queryByRole("region")).not.toBeInTheDocument();

    rerender(
      <PropertyCardGrid
        properties={[]}
        units={[]}
        canManage
        canDelete
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        isLoading={false}
        isError
        onRetry={onRetry}
        emptyTitle="No properties"
        emptyDescription="Add one"
      />,
    );
    expect(screen.getByText("Failed to load properties.")).toBeInTheDocument();

    rerender(
      <PropertyCardGrid
        properties={[]}
        units={[]}
        canManage
        canDelete
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        isLoading={false}
        isError={false}
        onRetry={onRetry}
        emptyTitle="No properties"
        emptyDescription="Add one"
        emptyActionLabel="Add property"
        onEmptyAction={onEmptyAction}
      />,
    );
    expect(screen.getByRole("button", { name: "Add property" })).toBeInTheDocument();
  });

  it("renders cards and triggers edit/delete/select callbacks", async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onToggleSelect = vi.fn();
    const { user } = renderWithProviders(
      <PropertyCardGrid
        properties={[property]}
        units={[]}
        canManage
        canDelete
        selected={new Set()}
        onToggleSelect={onToggleSelect}
        onEdit={onEdit}
        onDelete={onDelete}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        emptyTitle="No properties"
        emptyDescription="Add one"
      />,
      { auth: authState("Admin") },
    );

    await user.click(screen.getByRole("checkbox", { name: `Select property ${property.name}` }));
    expect(onToggleSelect).toHaveBeenCalledWith(property.id);

    await user.click(screen.getByRole("button", { name: `Edit property ${property.name}` }));
    expect(onEdit).toHaveBeenCalledWith(property);

    await user.click(screen.getByRole("button", { name: `Delete property ${property.name}` }));
    expect(onDelete).toHaveBeenCalledWith(property);
  });

  it("renders units loading and units error retry states", async () => {
    const onRetryUnits = vi.fn();
    renderWithProviders(
      <PropertyCardGrid
        properties={[property]}
        units={[]}
        canManage
        canDelete={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        unitsLoading
        emptyTitle="No properties"
        emptyDescription="Add one"
      />,
      { auth: authState("Admin") },
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    const { user } = renderWithProviders(
      <PropertyCardGrid
        properties={[property]}
        units={[]}
        canManage
        canDelete={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        unitsError
        onRetryUnits={onRetryUnits}
        emptyTitle="No properties"
        emptyDescription="Add one"
      />,
      { auth: authState("Admin") },
    );
    expect(screen.getByText("Unit metrics unavailable")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetryUnits).toHaveBeenCalledTimes(1);
  });
});
