import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/utils";
import DataTable, { TABLE_DENSITY_STORAGE_KEY, type DataTableColumn } from "./DataTable";

type Row = { id: number; name: string; amount: number };

const rows: Row[] = [
  { id: 1, name: "Alpha", amount: 100 },
  { id: 2, name: "Beta", amount: 250 },
];

const columns: DataTableColumn<Row>[] = [
  {
    id: "name",
    header: "Name",
    sortable: true,
    sortKey: "name",
    cell: (row) => row.name,
  },
  {
    id: "amount",
    header: "Amount",
    sortable: true,
    sortKey: "amount",
    align: "right",
    cell: (row) => `$${row.amount}`,
  },
  {
    id: "details",
    header: "Details",
    hideOnMobile: true,
    cell: (row) => `Row ${row.id}`,
  },
];

describe("DataTable", () => {
  it("renders sortable headers and reports sort changes", async () => {
    const onSortChange = vi.fn();
    const { user } = renderWithProviders(
      <DataTable
        title="Rows List"
        tableLabel="Rows"
        columns={columns}
        data={rows}
        sort={{ sortBy: "name", sortDir: "asc" }}
        onSortChange={onSortChange}
      />,
    );

    const nameHeader = screen.getByRole("columnheader", { name: "Name" });
    expect(nameHeader).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("columnheader", { name: "Amount" })).toHaveAttribute(
      "aria-sort",
      "none",
    );
    expect(screen.getByRole("columnheader", { name: "Details" })).not.toHaveAttribute("aria-sort");

    await user.click(screen.getByRole("button", { name: "Name" }));
    expect(onSortChange).toHaveBeenLastCalledWith({ sortBy: "name", sortDir: "desc" });

    await user.click(screen.getByRole("button", { name: "Amount" }));
    expect(onSortChange).toHaveBeenLastCalledWith({ sortBy: "amount", sortDir: "asc" });

    await user.click(screen.getByRole("button", { name: "Amount" }));
    expect(onSortChange).toHaveBeenLastCalledWith({ sortBy: "amount", sortDir: "asc" });
  });

  it("toggles sort direction for the active descending column", async () => {
    const onSortChange = vi.fn();
    const { user } = renderWithProviders(
      <DataTable
        tableLabel="Rows"
        columns={columns}
        data={rows}
        sort={{ sortBy: "name", sortDir: "desc" }}
        onSortChange={onSortChange}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Name" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await user.click(screen.getByRole("button", { name: "Name" }));
    expect(onSortChange).toHaveBeenCalledWith({ sortBy: "name", sortDir: "asc" });
  });

  it("renders selection checkboxes and toggles rows", async () => {
    const onToggle = vi.fn();
    const { user } = renderWithProviders(
      <DataTable
        tableLabel="Rows"
        columns={columns}
        data={rows}
        selection={{
          selected: new Set([1]),
          onToggle,
          getRowLabel: (row) => `Select row ${row.name}`,
        }}
      />,
    );

    const first = screen.getByRole("checkbox", { name: "Select row Alpha" });
    const second = screen.getByRole("checkbox", { name: "Select row Beta" });
    expect(first).toBeChecked();
    expect(second).not.toBeChecked();

    await user.click(second);
    expect(onToggle).toHaveBeenCalledWith(2);
  });

  it("shows skeleton rows and a busy table while loading", () => {
    renderWithProviders(
      <DataTable tableLabel="Rows" columns={columns} data={[]} isLoading skeletonRows={3} />,
    );

    expect(screen.getByRole("table", { name: "Rows" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getAllByTestId("data-table-skeleton-row")).toHaveLength(3);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
  });

  it("shows an error state with retry", async () => {
    const onRetry = vi.fn();
    const { user } = renderWithProviders(
      <DataTable
        tableLabel="Rows"
        columns={columns}
        data={[]}
        isError
        errorMessage="Failed to load rows."
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Failed to load rows.");
    await user.click(screen.getByRole("button", { name: "Retry loading" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows an empty state with a primary action", async () => {
    const onEmptyAction = vi.fn();
    const { user } = renderWithProviders(
      <DataTable
        tableLabel="Rows"
        columns={columns}
        data={[]}
        emptyTitle="No rows found"
        emptyDescription="Add a row to get started."
        emptyActionLabel="Add your first row"
        onEmptyAction={onEmptyAction}
      />,
    );

    expect(screen.getByText("No rows found")).toBeInTheDocument();
    expect(screen.getByText("Add a row to get started.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add your first row" }));
    expect(onEmptyAction).toHaveBeenCalledOnce();
  });

  it("persists row density in localStorage", async () => {
    const { user } = renderWithProviders(
      <DataTable tableLabel="Rows" columns={columns} data={rows} />,
    );

    const compact = screen.getByRole("radio", { name: "Compact density" });
    expect(screen.getByRole("radio", { name: "Comfortable density" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await user.click(compact);
    await waitFor(() => expect(localStorage.getItem(TABLE_DENSITY_STORAGE_KEY)).toBe("compact"));
    expect(compact).toHaveAttribute("aria-checked", "true");
  });

  it("reads persisted compact density on mount", () => {
    localStorage.setItem(TABLE_DENSITY_STORAGE_KEY, "compact");
    renderWithProviders(
      <DataTable
        tableLabel="Rows"
        columns={columns}
        data={rows}
        densityStorageKey={TABLE_DENSITY_STORAGE_KEY}
      />,
    );

    expect(screen.getByRole("radio", { name: "Compact density" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});
