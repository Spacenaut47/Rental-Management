import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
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

  it("shows navigation chord hints to staff but not to tenants", async () => {
    const { user, unmount } = renderWithProviders(<CommandPalette />, {
      auth: authState("Admin"),
    });

    await user.click(screen.getByRole("button", { name: /Open command palette/ }));
    const dashboard = screen.getByRole("option", { name: /Dashboard/ });
    expect(within(dashboard).getByText("g d")).toBeInTheDocument();
    unmount();

    const tenant = renderWithProviders(<CommandPalette />, { auth: authState("Tenant") });
    await tenant.user.click(screen.getByRole("button", { name: /Open command palette/ }));
    const portal = screen.getByRole("option", { name: /My portal/ });
    expect(within(portal).queryByText(/^g /)).not.toBeInTheDocument();
    expect(within(portal).getByText("/tenant")).toBeInTheDocument();
  });

  it("invokes the keyboard shortcuts callback from the palette", async () => {
    const onShowShortcuts = vi.fn();
    const { user } = renderWithProviders(<CommandPalette onShowShortcuts={onShowShortcuts} />, {
      auth: authState("Admin"),
    });

    await user.click(screen.getByRole("button", { name: /Open command palette/ }));
    await user.type(screen.getByRole("combobox", { name: "Search commands" }), "keyboard");
    await user.click(screen.getByRole("option", { name: /Keyboard shortcuts/ }));

    expect(onShowShortcuts).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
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

  it("jumps directly to a 360° hub when typing an entity code", async () => {
    const { user } = renderWithProviders(
      <>
        <CommandPalette />
        <LocationProbe />
      </>,
      { auth: authState("Admin") },
    );

    await user.click(screen.getByRole("button", { name: /Open command palette/ }));
    await user.type(screen.getByRole("combobox", { name: "Search commands" }), "lse-12");
    await user.click(screen.getByRole("option", { name: /Open LSE-012/ }));

    expect(screen.getByTestId("pathname")).toHaveTextContent("/leases/12");
  });

  it("displays entity code hints on search results and deduplicates exact code matches", async () => {
    stubApi({
      "/api/search": [
        {
          entityType: "Lease",
          id: 12,
          title: "Ada Lovelace",
          subtitle: "2A",
          href: "/leases/12",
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
    await user.type(screen.getByRole("combobox", { name: "Search commands" }), "LSE-012");

    const recordOption = await screen.findByRole("option", { name: /Ada Lovelace/ });
    expect(within(recordOption).getByText(/LSE-012 · Lease · 2A/)).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Open LSE-012/ })).not.toBeInTheDocument();
  });
});
