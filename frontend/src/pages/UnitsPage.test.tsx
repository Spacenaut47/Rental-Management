import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import UnitsPage from "./UnitsPage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import { dialogClosed, lease, property, selectFilter, unit } from "./pagesTestFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("UnitsPage", () => {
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
  it("renders enriched unit code and propertyName when properties list is empty", async () => {
    stubApi({
      "/api/units": paged([{ ...unit, code: "UNT-001", propertyName: "Alpha Property" }]),
      "/api/properties": paged([]),
    });

    renderWithProviders(<UnitsPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/UNT-001/)).toBeInTheDocument();
    expect(screen.getByText(/Alpha Property/)).toBeInTheDocument();
  });
});
