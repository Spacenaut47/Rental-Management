import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import PropertiesPage from "./PropertiesPage";
import SortFields from "../components/ui/SortFields";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="route">{`${location.pathname}${location.search}`}</div>;
}
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import { stubObjectUrls, dialogClosed, requestUrl, property } from "./pagesTestFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PropertiesPage", () => {
  it("filters, creates, edits and deletes properties", async () => {
    stubApi({ "/api/properties": paged([property]) });
    const { user } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    expect(
      await screen.findByRole("button", { name: "Edit property Alpha Property" }),
    ).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Alpha");
    expect(await screen.findByText("Search: Alpha")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    await waitFor(() => {
      expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
      expect(screen.queryByText("Search: Alpha")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Add property" }));
    expect(await screen.findByRole("dialog", { name: "Create property" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "New Property");
    await user.type(screen.getByLabelText("Address Line 1"), "2 Main Street");
    await user.type(screen.getByLabelText("City"), "Chicago");
    await user.type(screen.getByLabelText("State"), "IL");
    await user.type(screen.getByLabelText("ZIP / Postal"), "60601");
    await user.type(screen.getByLabelText("Country"), "USA");
    await user.click(screen.getByRole("button", { name: "Create Property" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit property Alpha Property" }));
    expect(await screen.findByRole("dialog", { name: "Edit property" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Renamed Property");
    await user.click(screen.getByRole("button", { name: "Save Property" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete property Alpha Property" }));
    expect(await screen.findByRole("alertdialog", { name: "Delete property" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("keeps the property editor open and shows a server error when save fails", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.method === "POST") {
        return new Response(JSON.stringify({ message: "Property name already exists." }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify(paged([property])), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { user } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Add property" }));
    expect(await screen.findByRole("dialog", { name: "Create property" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "Duplicate Property");
    await user.type(screen.getByLabelText("Address Line 1"), "3 Main Street");
    await user.type(screen.getByLabelText("City"), "Chicago");
    await user.type(screen.getByLabelText("State"), "IL");
    await user.type(screen.getByLabelText("ZIP / Postal"), "60601");
    await user.type(screen.getByLabelText("Country"), "USA");
    await user.click(screen.getByRole("button", { name: "Create Property" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Property name already exists.");
    expect(screen.getByRole("dialog", { name: "Create property" })).toBeInTheDocument();
  });
  it("syncs page, search and sort to the URL when filters are applied", async () => {
    stubApi({ "/api/properties": paged([property]) });
    const { user } = renderWithProviders(
      <>
        <PropertiesPage />
        <LocationProbe />
      </>,
      { auth: authState("Admin") },
    );

    expect(
      await screen.findByRole("button", { name: "Edit property Alpha Property" }),
    ).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Alpha");
    expect(await screen.findByText("Search: Alpha")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Name" }));

    await waitFor(() => {
      const route = screen.getByTestId("route").textContent ?? "";
      expect(route).toContain("page=1");
      expect(route).toContain("search=Alpha");
      expect(route).toContain("sortBy=name");
      expect(route).toContain("sortDir=asc");
    });
  });

  it("opens the matching editor from an edit deep link and clears the param on close", async () => {
    stubApi({ "/api/properties/1": property, "/api/properties": paged([property]) });
    const { user } = renderWithProviders(
      <>
        <PropertiesPage />
        <LocationProbe />
      </>,
      { auth: authState("Admin"), route: "/properties?edit=1" },
    );

    expect(await screen.findByRole("dialog", { name: "Edit property" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Alpha Property");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await dialogClosed();

    await waitFor(() => {
      expect(screen.getByTestId("route").textContent).not.toContain("edit=");
    });
  });

  it("bulk deletes selected rows and reports the count", async () => {
    const second = { ...property, id: 2, name: "Beta Property" };
    const fetchMock = stubApi({ "/api/properties": paged([property, second]) });
    const { user, store } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    expect(
      await screen.findByRole("button", { name: "Edit property Alpha Property" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select property Alpha Property" }));
    await user.click(screen.getByRole("checkbox", { name: "Select property Beta Property" }));
    await user.click(screen.getByRole("button", { name: "Delete selected" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      const deletes = fetchMock.mock.calls.filter(
        ([input]) => (input as Request).method === "DELETE",
      );
      expect(deletes).toHaveLength(2);
      expect(
        store.getState().toasts.some((toast) => toast.message === "2 properties deleted"),
      ).toBe(true);
      expect(
        screen.queryByRole("checkbox", { name: "Select property Alpha Property" }),
      ).not.toBeInTheDocument();
    });
  });
  it("exports the current list as CSV", async () => {
    const fetchMock = stubApi({
      "/api/properties": paged([property]),
      "/exports/properties": "id,name\n1,Alpha Property",
    });
    const click = stubObjectUrls();
    const { user } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Export properties CSV" }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) =>
          requestUrl(input).startsWith("http://localhost/api/exports/properties?"),
        ),
      ).toBe(true);
    });
    click.mockRestore();
  });
});
it("hides write controls from Staff on PropertiesPage", async () => {
  stubApi({
    "/api/properties": paged([
      {
        id: 1,
        name: "Alpha",
        addressLine1: "1 Main",
        city: "Austin",
        state: "TX",
        zip: "78701",
        country: "US",
      },
    ]),
  });

  renderWithProviders(<PropertiesPage />, { auth: authState("Staff") });

  expect(await screen.findByText(/Alpha/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Add/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Edit property Alpha" })).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
});

it("toggles between table and architectural grid view and persists to localStorage", async () => {
  stubApi({
    "/api/properties": paged([property]),
    "/api/units": paged([
      {
        id: 10,
        propertyId: property.id,
        unitNumber: "101",
        bedrooms: 2,
        bathrooms: 1,
        rent: 1500,
        sizeSqFt: 850,
        isOccupied: true,
      },
    ]),
  });

  const { user } = renderWithProviders(<PropertiesPage />, { auth: authState("Admin") });

  expect(await screen.findByRole("table", { name: "Properties" })).toBeInTheDocument();

  await user.click(screen.getByRole("radio", { name: "Grid" }));

  expect(
    await screen.findByRole("region", { name: "Properties architectural grid" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "Alpha Property occupancy" })).toBeInTheDocument();
  expect(screen.getByText("$1,500.00")).toBeInTheDocument();
  expect(window.localStorage.getItem("rm_properties_view")).toBe("grid");
});

describe("SortFields", () => {
  it("reports changes to both sort controls", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(
      <SortFields
        options={[{ value: "name", label: "Name" }]}
        value={{ sortBy: "name", sortDir: "desc" }}
        onChange={onChange}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Sort by"), "name");
    await user.selectOptions(screen.getByLabelText("Direction"), "asc");

    expect(onChange).toHaveBeenCalledWith({ sortBy: "name", sortDir: "asc" });
  });
});
