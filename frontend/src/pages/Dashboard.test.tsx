import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import Dashboard from "./Dashboard";
import { renderWithProviders } from "../test/utils";

const quickLinks: Array<[string, string]> = [
  ["Properties", "/properties"],
  ["Tenants", "/tenants"],
  ["Units", "/units"],
  ["Leases", "/leases"],
  ["Payments", "/payments"],
  ["Maintenance", "/maintenance"],
];

describe("Dashboard", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              properties: 3,
              tenants: 8,
              units: 12,
              occupiedUnits: 9,
              activeLeases: 7,
              openMaintenance: 2,
              totalPayments: 4500,
              monthlyRent: 1200,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
      )
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the welcome message", () => {
    renderWithProviders(<Dashboard />);

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Welcome! Use the sidebar to navigate.")).toBeInTheDocument();
  });

  it("links to every management section with an icon", () => {
    renderWithProviders(<Dashboard />);

    for (const [label, href] of quickLinks) {
      const link = screen.getByRole("link", { name: new RegExp(`^${label}`) });
      expect(link).toHaveAttribute("href", href);
      expect(link.querySelector("svg")).toBeInTheDocument();
    }
  });
});
