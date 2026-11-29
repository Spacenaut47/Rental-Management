import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { authState, renderWithProviders } from "../../test/utils";
import CommandPalette from "./CommandPalette";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="pathname">{location.pathname}</div>;
}

describe("CommandPalette", () => {
  it("opens with Ctrl+K and navigates to a matching section", async () => {
    const { user } = renderWithProviders(
      <>
        <CommandPalette />
        <LocationProbe />
      </>,
      { auth: authState("Admin") }
    );

    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "Search commands" }), "audit");
    await user.click(screen.getByRole("option", { name: /Audit/ }));

    expect(screen.getByTestId("pathname")).toHaveTextContent("/admin/audit");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes with Escape", async () => {
    const { user } = renderWithProviders(<CommandPalette />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: "Open command palette" }));
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not offer admin-only sections to tenants", async () => {
    const { user } = renderWithProviders(<CommandPalette />, { auth: authState("Tenant") });

    await user.click(screen.getByRole("button", { name: "Open command palette" }));
    await user.type(screen.getByRole("textbox", { name: "Search commands" }), "audit");

    expect(screen.queryByRole("option", { name: /Audit/ })).not.toBeInTheDocument();
  });
});
