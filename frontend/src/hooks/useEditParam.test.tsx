import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { useEditParam } from "./useEditParam";
import { renderWithProviders } from "../test/utils";

function Harness() {
  const { editId, clearEditParam } = useEditParam();
  const location = useLocation();
  return (
    <div>
      <span data-testid="edit-id">{editId ?? "none"}</span>
      <span data-testid="search">{location.search}</span>
      <button type="button" onClick={clearEditParam}>
        Clear edit
      </button>
    </div>
  );
}

describe("useEditParam", () => {
  it("preserves existing query params when edit is absent", async () => {
    const { user } = renderWithProviders(<Harness />, {
      route: "/payments?page=1&leaseId=7",
    });

    expect(screen.getByTestId("edit-id")).toHaveTextContent("none");
    await user.click(screen.getByRole("button", { name: "Clear edit" }));
    expect(screen.getByTestId("search")).toHaveTextContent("?page=1&leaseId=7");
  });

  it("removes only edit when present", async () => {
    const { user } = renderWithProviders(<Harness />, {
      route: "/payments?page=1&leaseId=7&edit=4",
    });

    expect(screen.getByTestId("edit-id")).toHaveTextContent("4");
    await user.click(screen.getByRole("button", { name: "Clear edit" }));
    expect(screen.getByTestId("search")).toHaveTextContent("?page=1&leaseId=7");
    expect(screen.getByTestId("edit-id")).toHaveTextContent("none");
  });
});
