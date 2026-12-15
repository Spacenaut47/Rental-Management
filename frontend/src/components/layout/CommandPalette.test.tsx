import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { stubApi } from "../../test/apiStub";
import { authState, renderWithProviders } from "../../test/utils";
import CommandPalette from "./CommandPalette";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="pathname">{`${location.pathname}${location.search}`}</div>;
}

describe("CommandPalette", () => {
  it("opens with Ctrl+K and navigates to a matching section", async () => {
    const { user } = renderWithProviders(
      <>
        <CommandPalette />
        <LocationProbe />
      </>,
      { auth: authState("Admin") },
    );

    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

    await user.type(screen.getByRole("combobox", { name: "Search commands" }), "audit");
    await user.click(screen.getByRole("option", { name: /Audit/ }));

    expect(screen.getByTestId("pathname")).toHaveTextContent("/admin/audit");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens matching records from search results", async () => {
    stubApi({
      "/api/search": [
        {
          entityType: "Property",
          id: 7,
          title: "Alpha Property",
          subtitle: "Springfield",
          href: "/properties?edit=7",
        },
      ],
    });
    const { user } = renderWithProviders(
      <>
        <CommandPalette />
        <LocationProbe />
      </>,
      { auth: authState("Admin") },
    );

    await user.click(screen.getByRole("button", { name: /Open command palette/ }));
    await user.type(screen.getByRole("combobox", { name: "Search commands" }), "Alpha");
    await user.click(await screen.findByRole("option", { name: /Alpha Property/ }));

    expect(screen.getByTestId("pathname")).toHaveTextContent("/properties?edit=7");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes with Escape", async () => {
    const { user } = renderWithProviders(<CommandPalette />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: /Open command palette/ }));
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not offer admin-only sections to tenants", async () => {
    const { user } = renderWithProviders(<CommandPalette />, { auth: authState("Tenant") });

    await user.click(screen.getByRole("button", { name: /Open command palette/ }));
    await user.type(screen.getByRole("combobox", { name: "Search commands" }), "audit");

    expect(screen.queryByRole("option", { name: /Audit/ })).not.toBeInTheDocument();
  });

  it("ignores unsafe external hrefs returned by search", async () => {
    stubApi({
      "/api/search": [
        {
          entityType: "Property",
          id: 9,
          title: "Evil External",
          subtitle: "Host",
          href: "https://evil.example/phish",
        },
      ],
    });
    const { user } = renderWithProviders(<CommandPalette />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: /Open command palette/ }));
    await user.type(screen.getByRole("combobox", { name: "Search commands" }), "Evil");
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(screen.queryByRole("option", { name: /Evil External/ })).not.toBeInTheDocument();
  });
});
