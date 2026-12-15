import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import PaginationControls from "./PaginationControls";

describe("PaginationControls", () => {
  it("disables navigation at the boundaries", () => {
    renderWithProviders(
      <PaginationControls page={1} pageSize={20} total={45} onPageChange={() => {}} />,
    );

    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
  });

  it("changes pages through the navigation buttons", async () => {
    const onPageChange = vi.fn();
    const { user } = renderWithProviders(
      <PaginationControls page={2} pageSize={20} total={45} onPageChange={onPageChange} />,
    );

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });
});
