import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import TenantsPage from "./TenantsPage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import { dialogClosed, tenant } from "./pagesTestFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TenantsPage", () => {
  it("filters, creates, edits and deletes tenants", async () => {
    stubApi({ "/api/tenants": paged([tenant]) });
    const { user } = renderWithProviders(<TenantsPage />, { auth: authState("Admin") });

    expect(
      await screen.findByRole("button", { name: "Edit tenant Ada Lovelace" }),
    ).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Ada");
    expect(await screen.findByText("Search: Ada")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add tenant" }));
    expect(await screen.findByRole("dialog", { name: "Create tenant" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("First Name"), "Grace");
    await user.type(screen.getByLabelText("Last Name"), "Hopper");
    await user.type(screen.getByLabelText("Email"), "grace@test.local");
    await user.click(screen.getByRole("button", { name: "Create Tenant" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit tenant Ada Lovelace" }));
    expect(await screen.findByRole("dialog", { name: "Edit tenant" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "ada@renamed.local");
    await user.click(screen.getByRole("button", { name: "Save Tenant" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete tenant Ada Lovelace" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });
  it("confirms bulk delete on TenantsPage before calling delete", async () => {
    const fetchMock = stubApi({
      "/api/tenants": paged([
        { id: 1, firstName: "Jane", lastName: "Doe", email: "jane@test.local" },
      ]),
    });

    const { user } = renderWithProviders(<TenantsPage />, { auth: authState("Admin") });

    await user.click(await screen.findByLabelText("Select tenant Jane Doe"));
    await user.click(screen.getByRole("button", { name: "Delete selected" }));

    expect(await screen.findByRole("alertdialog", { name: "Delete tenant" })).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) => input instanceof Request && input.method === "DELETE"),
    ).toBe(false);

    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([input]) => input instanceof Request && input.method === "DELETE",
        ),
      ).toBe(true),
    );
  });
});
