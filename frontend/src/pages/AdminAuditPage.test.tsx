import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import AdminAuditPage from "./AdminAuditPage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import { dialogClosed } from "./pagesTestFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AdminAuditPage", () => {
  it("filters audit entries", async () => {
    stubApi({
      "/api/admin/audit": paged([
        {
          id: 1,
          actor: "admin",
          action: "Created",
          entityName: "Property",
          entityId: 1,
          details: "Alpha Property",
          atUtc: "2026-01-01T00:00:00Z",
        },
      ]),
    });
    const { user } = renderWithProviders(<AdminAuditPage />, { auth: authState("Admin") });

    expect(await screen.findByText("Created • Property #1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Filter audit entries" }));
    await user.type(screen.getByLabelText("Entity"), "Property");
    await user.type(screen.getByLabelText("Search"), "admin");
    await user.click(screen.getByRole("button", { name: "Apply audit filter" }));
    await dialogClosed();
  });
});
