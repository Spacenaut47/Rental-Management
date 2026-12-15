import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import Dashboard from "./Dashboard";
import { stubApi } from "../test/apiStub";
import { renderWithProviders } from "../test/utils";

const quickLinks: Array<[string, string]> = [
  ["Properties", "/properties"],
  ["Tenants", "/tenants"],
  ["Units", "/units"],
  ["Leases", "/leases"],
  ["Payments", "/payments"],
  ["Maintenance", "/maintenance"],
];

const analytics = {
  days: 30,
  collected: 4500,
  previousCollected: 4000,
  changePercent: 12.5,
  occupancyRate: 75,
  leasesExpiringSoon: 2,
  revenueTrend: [
    { date: "2026-01-01", amount: 100 },
    { date: "2026-01-02", amount: 250 },
  ],
  maintenanceByStatus: [{ status: "Open", count: 2 }],
};

function stubDashboard(analyticsData: typeof analytics | null = analytics) {
  return stubApi({
    "/api/dashboard/summary": {
      properties: 3,
      tenants: 8,
      units: 12,
      occupiedUnits: 9,
      activeLeases: 7,
      openMaintenance: 2,
      totalPayments: 4500,
      monthlyRent: 1200,
    },
    // A null payload omits the analytics fixture entirely, so the stub
    // answers 404 for that endpoint (used by the error-state test).
    ...(analyticsData === null ? {} : { "/api/dashboard/analytics": analyticsData }),
  });
}

describe("Dashboard", () => {
  it("renders the welcome message", () => {
    stubDashboard();
    renderWithProviders(<Dashboard />);

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Welcome! Use the sidebar to navigate.")).toBeInTheDocument();
  });

  it("links to every management section with an icon", () => {
    stubDashboard();
    renderWithProviders(<Dashboard />);

    for (const [label, href] of quickLinks) {
      const link = screen.getByRole("link", { name: new RegExp(`^${label}`) });
      expect(link).toHaveAttribute("href", href);
      expect(link.querySelector("svg")).toBeInTheDocument();
    }
  });

  it("renders analytics and reloads them when the period changes", async () => {
    const fetchMock = stubDashboard();
    const { user } = renderWithProviders(<Dashboard />);

    expect(await screen.findByText("75.0%")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Daily rent collected" })).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Analytics period"), "90");
    expect(await screen.findByText("75.0%")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        (input instanceof Request ? input.url : String(input)).includes("days=90"),
      ),
    ).toBe(true);
  });

  it("shows a loading state for maintenance status before data arrives", () => {
    stubDashboard();
    renderWithProviders(<Dashboard />);

    expect(screen.getByText("Loading maintenance status…")).toBeInTheDocument();
  });

  it("shows an empty state when there are no maintenance requests", async () => {
    stubDashboard({ ...analytics, maintenanceByStatus: [] });
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("No maintenance requests yet")).toBeInTheDocument();
  });

  it("shows an error with a retry button when the analytics request fails", async () => {
    // No analytics fixture: the stub answers 404 for that endpoint.
    const fetchMock = stubDashboard(null);
    const { user } = renderWithProviders(<Dashboard />);

    expect(await screen.findByText("Maintenance status could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("No maintenance requests yet")).not.toBeInTheDocument();

    const analyticsCalls = () =>
      fetchMock.mock.calls.filter(([input]) =>
        (input instanceof Request ? input.url : String(input)).includes("/api/dashboard/analytics"),
      ).length;
    const before = analyticsCalls();
    expect(before).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(analyticsCalls()).toBeGreaterThan(before);
    expect(await screen.findByText("Maintenance status could not be loaded.")).toBeInTheDocument();
  });

  it("reports new revenue instead of zero growth when the previous period is empty", async () => {
    stubDashboard({ ...analytics, collected: 14459.75, previousCollected: 0, changePercent: 0 });
    renderWithProviders(<Dashboard />);

    expect(
      await screen.findByText("$14,459.75 collected · New revenue vs previous period"),
    ).toBeInTheDocument();
  });

  it("formats the payments received tile as currency", async () => {
    stubDashboard();
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("$4,500.00")).toBeInTheDocument();
  });

  it("shows an error with a retry button when the workspace summary fails", async () => {
    // No summary fixture: the stub answers 404 for that endpoint.
    stubApi({ "/api/dashboard/analytics": analytics });
    renderWithProviders(<Dashboard />);

    expect(
      await screen.findByText("The workspace summary could not be loaded."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry loading summary" })).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
  });

  it("shows a retry for revenue analytics instead of loading forever when they fail", async () => {
    stubDashboard(null);
    renderWithProviders(<Dashboard />);

    expect(
      await screen.findByRole("button", { name: "Retry revenue analytics" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading revenue trend…")).not.toBeInTheDocument();
  });

  it("shows an empty state when there is no revenue in the period", async () => {
    stubDashboard({ ...analytics, revenueTrend: [] });
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("No revenue data for this period.")).toBeInTheDocument();
  });
});
