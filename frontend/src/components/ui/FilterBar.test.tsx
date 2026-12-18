import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/utils";
import FilterBar, { FilterSelect } from "./FilterBar";

function ControlledFilterBar({ onChange }: { onChange?: (value: string) => void }) {
  const [search, setSearch] = useState("");
  return (
    <FilterBar
      searchValue={search}
      searchPlaceholder="Search rows"
      onSearchChange={(value) => {
        setSearch(value);
        onChange?.(value);
      }}
      activeFilters={
        search
          ? [
              {
                key: "status",
                label: "Status",
                value: "Active",
                onRemove: () => setSearch(""),
              },
            ]
          : []
      }
      onClearAll={() => setSearch("")}
    />
  );
}

describe("FilterBar", () => {
  it("renders an inline search input and reports changes", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(<ControlledFilterBar onChange={onChange} />);

    expect(screen.getByRole("region", { name: "Filters" })).toBeInTheDocument();
    const input = screen.getByRole("searchbox", { name: "Search" });
    expect(input).toHaveAttribute("placeholder", "Search rows");

    await user.type(input, "abc");

    expect(input).toHaveValue("abc");
    expect(onChange).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith("abc");
    });
  });

  it("cancels pending debounced search when Clear all is clicked", async () => {
    const onSearchChange = vi.fn();
    const onClearAll = vi.fn();
    const { user } = renderWithProviders(
      <FilterBar
        searchValue=""
        onSearchChange={onSearchChange}
        activeFilters={[{ key: "status", label: "Status", value: "Active", onRemove: vi.fn() }]}
        onClearAll={onClearAll}
      />,
    );

    const input = screen.getByRole("searchbox", { name: "Search" });
    fireEvent.change(input, { target: { value: "pending" } });
    await user.click(screen.getByRole("button", { name: "Clear all" }));

    expect(input).toHaveValue("");
    expect(onClearAll).toHaveBeenCalledOnce();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(onSearchChange).not.toHaveBeenCalled();
  });

  it("shows active filter chips and removes them", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(<ControlledFilterBar onChange={onChange} />);

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Alpha");

    expect(await screen.findByText("Active filters")).toBeInTheDocument();
    expect(screen.getByText("Search: Alpha")).toBeInTheDocument();
    expect(screen.getByText("Status: Active")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove Status filter" }));
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
  });

  it("clears search and filters with Clear all", async () => {
    const onClearAll = vi.fn();
    const { user } = renderWithProviders(
      <FilterBar
        searchValue="Alpha"
        onSearchChange={vi.fn()}
        activeFilters={[{ key: "status", label: "Status", value: "Active", onRemove: vi.fn() }]}
        onClearAll={onClearAll}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onClearAll).toHaveBeenCalledOnce();
  });

  it("selects a quick filter option", async () => {
    const onValueChange = vi.fn();
    const { user } = renderWithProviders(
      <FilterSelect
        label="Property"
        value="all"
        onValueChange={onValueChange}
        options={[
          { value: "1", label: "#1 — Alpha" },
          { value: "2", label: "#2 — Beta" },
        ]}
        allLabel="All properties"
      />,
    );

    const trigger = screen.getByRole("combobox", { name: "Property" });
    expect(trigger).toHaveTextContent("All properties");

    await user.click(trigger);
    const option = await screen.findByRole("option", { name: "#2 — Beta" });
    await user.click(option);

    expect(onValueChange).toHaveBeenCalledWith("2");
  });
});
