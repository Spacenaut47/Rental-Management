import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import UnitsPage from "./UnitsPage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import { dialogClosed, lease, property, selectFilter, tenant, unit } from "./pagesTestFixtures";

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

function stubUnitsPage() {
  return stubApi({
    "/api/units": paged([
      { ...unit, isOccupied: true },
      { ...unit, id: 2, unitNumber: "2B", isOccupied: false },
    ]),
    "/api/properties": paged([property]),
    "/api/leases": paged([lease]),
    "/api/tenants": paged([tenant]),
    "/api/maintenance": paged([]),
  });
}

describe("UnitsPage availability grid", () => {
  it("toggles between the DataTable and UnitAvailabilityGrid and persists the choice", async () => {
    stubUnitsPage();
    const { user, unmount } = renderWithProviders(<UnitsPage />, {
      auth: authState("Admin"),
    });

    expect(await screen.findByRole("button", { name: "Edit unit 2A" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Units" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Table" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "Grid" }));

    expect(
      await screen.findByRole("region", { name: "Unit availability grid" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Units" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("rm_units_view")).toBe("grid");

    const occupied = await screen.findByRole("article", { name: "Unit 1 - 2A, Occupied" });
    expect(within(occupied).getByText("Occupied")).toBeInTheDocument();
    expect(within(occupied).getByRole("link", { name: "Ada Lovelace" })).toHaveAttribute(
      "href",
      "/tenants/1",
    );
    expect(within(occupied).getByRole("link", { name: "Lease #1" })).toHaveAttribute(
      "href",
      "/leases?edit=1",
    );

    await user.click(within(occupied).getByRole("button", { name: "Edit Unit #1 - 2A" }));
    expect(await screen.findByRole("dialog", { name: "Edit unit" })).toBeInTheDocument();

    unmount();
    renderWithProviders(<UnitsPage />, { auth: authState("Admin") });
    expect(
      await screen.findByRole("region", { name: "Unit availability grid" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute("aria-checked", "true");
  });

  it("falls back to the table and still toggles when web storage is unavailable", async () => {
    stubUnitsPage();
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    try {
      const { user } = renderWithProviders(<UnitsPage />, {
        auth: authState("Manager"),
      });

      expect(await screen.findByRole("table", { name: "Units" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Table" })).toHaveAttribute("aria-checked", "true");

      await user.click(screen.getByRole("radio", { name: "Grid" }));
      expect(
        await screen.findByRole("region", { name: "Unit availability grid" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute("aria-checked", "true");
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it("surfaces maintenance query errors in grid view and retries them", async () => {
    let failMaintenance = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const raw =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const url = new URL(raw, "http://localhost");
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        if (url.pathname === "/api/properties") return json(paged([property]));
        if (url.pathname === "/api/units") return json(paged([{ ...unit, isOccupied: false }]));
        if (url.pathname === "/api/leases") return json(paged([]));
        if (url.pathname === "/api/tenants") return json(paged([tenant]));
        if (url.pathname === "/api/maintenance") {
          if (failMaintenance) return json({ message: "Maintenance error" }, 500);
          return json(
            paged([
              {
                id: 9,
                propertyId: 1,
                unitId: 1,
                title: "Leak",
                priority: 2,
                status: 1,
                createdAtUtc: "2026-01-01T00:00:00Z",
              },
            ]),
          );
        }
        return json({ message: "Not found" }, 404);
      }),
    );

    const { user } = renderWithProviders(<UnitsPage />, { auth: authState("Admin") });
    await screen.findByRole("table", { name: "Units" });
    await user.click(screen.getByRole("radio", { name: "Grid" }));

    expect(await screen.findByText("Failed to load unit availability status.")).toBeInTheDocument();
    failMaintenance = false;
    await user.click(screen.getByRole("button", { name: "Retry loading" }));

    const maintenanceCard = await screen.findByRole("article", {
      name: "Unit 1 - 2A, Maintenance",
    });
    expect(within(maintenanceCard).getByText("Maintenance")).toBeInTheDocument();
  });
});
