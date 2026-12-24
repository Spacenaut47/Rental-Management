import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, within } from "@testing-library/react";
import Dashboard from "./Dashboard";
import {
  DEFAULT_CURRENCY,
  formatAxisCurrency,
  resetExchangeRates,
  setCurrency,
  setExchangeRates,
} from "../lib/currency";
import { stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.now();

function isoDaysFromNow(days: number): string {
  return new Date(NOW + days * DAY_MS).toISOString();
}

function utcFirstOfMonth(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

const leases = [
  {
    id: 1,
    unitId: 1,
    tenantId: 1,
    startDateUtc: isoDaysFromNow(-100),
    endDateUtc: isoDaysFromNow(10),
    monthlyRent: 1200,
    isActive: true,
    storedIsActive: true,
  },
  {
    id: 2,
    unitId: 2,
    tenantId: 2,
    startDateUtc: isoDaysFromNow(-30),
    endDateUtc: isoDaysFromNow(200),
    monthlyRent: 1400,
    isActive: true,
    storedIsActive: true,
  },
  {
    id: 3,
    unitId: 3,
    tenantId: 3,
    startDateUtc: isoDaysFromNow(20),
    endDateUtc: isoDaysFromNow(400),
    monthlyRent: 1500,
    isActive: false,
    storedIsActive: true,
  },
];

const maintenance = [
  {
    id: 4,
    title: "Burst pipe",
    priority: 4,
    status: 1,
    createdAtUtc: isoDaysFromNow(-2),
  },
  {
    id: 5,
    title: "Leaky faucet",
    priority: 2,
    status: 2,
    createdAtUtc: isoDaysFromNow(-1),
  },
  {
    id: 6,
    title: "Resolved leak",
    priority: 4,
    status: 4,
    createdAtUtc: isoDaysFromNow(-5),
  },
];

const summary = {
  properties: 3,
  tenants: 8,
  units: 12,
  occupiedUnits: 9,
  activeLeases: 7,
  openMaintenance: 2,
  totalPayments: 4500,
  monthlyRent: 1200,
  actionLeases: leases,
  actionMaintenance: maintenance,
};

const analytics = {
  days: 180,
  collected: 4500,
  previousCollected: 4000,
  changePercent: 12.5,
  occupancyRate: 75,
  leasesExpiringSoon: 2,
  revenueTrend: [
    { date: utcFirstOfMonth(), amount: 500 },
    { date: isoDaysFromNow(-45).slice(0, 10), amount: 250 },
  ],
  maintenanceByStatus: [
    { status: "Open", count: 2 },
    { status: "InProgress", count: 1 },
  ],
};

type StubOptions = {
  summary?: typeof summary | null;
  analytics?: typeof analytics | null;
};

function stubDashboard(options: StubOptions = {}) {
  const fixtures: Record<string, unknown> = {};
  if (options.summary !== null) fixtures["/api/dashboard/summary"] = options.summary ?? summary;
  if (options.analytics !== null) {
    fixtures["/api/dashboard/analytics"] = options.analytics ?? analytics;
  }
  return stubApi(fixtures);
}

describe("Dashboard", () => {
  beforeEach(() => {
    resetExchangeRates();
    setCurrency(DEFAULT_CURRENCY);
  });
  afterEach(() => {
    resetExchangeRates();
    setCurrency(DEFAULT_CURRENCY);
  });

  it("renders the welcome message", () => {
    stubDashboard();
    renderWithProviders(<Dashboard />);

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Welcome! Use the sidebar to navigate.")).toBeInTheDocument();
  });

  it("renders KPI cards with currency, delta, sparkline, and click-through links", async () => {
    stubDashboard();
    renderWithProviders(<Dashboard />, { auth: authState("Admin") });

    const summaryRegion = screen.getByRole("region", { name: "Workspace summary" });
    expect(await within(summaryRegion).findByText("$4,500.00")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("Monthly collected")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("Occupancy rate")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("Active leases")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("Open maintenance")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("75.0%")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("7")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("2")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("+12.5% vs previous period")).toBeInTheDocument();
    expect(
      within(summaryRegion).getByRole("img", { name: "Monthly collected trend" }),
    ).toBeInTheDocument();
    expect(within(summaryRegion).getByText("of $1,200 expected rent")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "View Monthly collected" })).toHaveAttribute(
      "href",
      "/payments",
    );
    expect(screen.getByRole("link", { name: "View Occupancy rate" })).toHaveAttribute(
      "href",
      "/units",
    );
    expect(screen.getByRole("link", { name: "View Active leases" })).toHaveAttribute(
      "href",
      "/leases",
    );
    expect(screen.getByRole("link", { name: "View Open maintenance" })).toHaveAttribute(
      "href",
      "/maintenance",
    );
  });

  it("renders accessible charts and reloads analytics when the timeframe changes", async () => {
    const fetchMock = stubDashboard();
    const { user } = renderWithProviders(<Dashboard />);

    expect(
      await screen.findByRole("img", {
        name: "Bar chart of monthly rent collected versus expected rent for the last 6M",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Occupancy donut chart: 9 occupied and 3 vacant of 12 units",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Area chart of daily rent payments for the last 6M",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Horizontal bar chart of maintenance requests by status",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Occupancy")).toBeInTheDocument();
    expect(screen.getByText("Maintenance breakdown")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();

    const analyticsCallUrls = () =>
      fetchMock.mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input)));
    expect(
      analyticsCallUrls().some((url) => url.includes("/api/dashboard/analytics?days=180")),
    ).toBe(true);

    await user.click(screen.getByRole("tab", { name: "12M" }));

    expect(await screen.findByRole("tab", { name: "12M", selected: true })).toBeInTheDocument();
    expect(
      analyticsCallUrls().some((url) => url.includes("/api/dashboard/analytics?days=365")),
    ).toBe(true);
  });

  it("shows skeleton loading states before data arrives", () => {
    stubDashboard();
    renderWithProviders(<Dashboard />);

    const summaryRegion = screen.getByRole("region", { name: "Workspace summary" });
    expect(summaryRegion).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading Monthly collected…")).toBeInTheDocument();
    expect(screen.getByText("Loading revenue analytics…")).toBeInTheDocument();
    expect(screen.getByText("Loading maintenance status…")).toBeInTheDocument();
  });

  it("shows an empty state when there are no maintenance requests", async () => {
    stubDashboard({ analytics: { ...analytics, maintenanceByStatus: [] } });
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("No maintenance requests yet")).toBeInTheDocument();
  });

  it("shows an error with a retry button when the analytics request fails", async () => {
    const fetchMock = stubDashboard({ analytics: null });
    const { user } = renderWithProviders(<Dashboard />);

    expect(
      await screen.findByRole("button", { name: "Retry revenue analytics" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Revenue analytics could not be loaded.").length).toBeGreaterThan(0);
    expect(
      screen.getByText("Occupancy and maintenance status could not be loaded."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading revenue analytics…")).not.toBeInTheDocument();

    const analyticsCalls = () =>
      fetchMock.mock.calls.filter(([input]) =>
        (input instanceof Request ? input.url : String(input)).includes("/api/dashboard/analytics"),
      ).length;
    const before = analyticsCalls();
    expect(before).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Retry revenue analytics" }));
    expect(analyticsCalls()).toBeGreaterThan(before);

    const beforeOccupancyRetry = analyticsCalls();
    await user.click(screen.getByRole("button", { name: "Retry occupancy analytics" }));
    expect(analyticsCalls()).toBeGreaterThan(beforeOccupancyRetry);
  });

  it("clears stale collected values when switching to a failing timeframe", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      const ok = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      if (url.includes("/api/dashboard/summary")) return ok(summary);
      if (url.includes("/api/dashboard/analytics?days=365")) {
        return new Response(JSON.stringify({ message: "Unsupported days" }), { status: 400 });
      }
      if (url.includes("/api/dashboard/analytics")) return ok(analytics);
      if (url.includes("/api/leases")) return ok({ items: [], total: 0, page: 1, pageSize: 200 });
      if (url.includes("/api/maintenance"))
        return ok({ items: [], total: 0, page: 1, pageSize: 200 });
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(<Dashboard />);
    const summaryRegion = screen.getByRole("region", { name: "Workspace summary" });
    expect(await within(summaryRegion).findByText("$4,500.00")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "12M" }));

    expect(
      await screen.findByRole("button", { name: "Retry revenue analytics" }),
    ).toBeInTheDocument();
    expect(within(summaryRegion).queryByText("$4,500.00")).not.toBeInTheDocument();
    expect(screen.queryByText(/\$4,500\.00 collected/)).not.toBeInTheDocument();
  });

  it("reports new revenue instead of zero growth when the previous period is empty", async () => {
    stubDashboard({
      analytics: { ...analytics, collected: 14459.75, previousCollected: 0, changePercent: 0 },
    });
    renderWithProviders(<Dashboard />);

    expect(
      await screen.findByText("$14,459.75 collected · New revenue vs previous period"),
    ).toBeInTheDocument();
  });

  it("shows an error with a retry button when the workspace summary fails", async () => {
    const fetchMock = stubDashboard({ summary: null });
    const { user } = renderWithProviders(<Dashboard />);

    expect(
      await screen.findByText("The workspace summary could not be loaded."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry loading summary" })).toBeInTheDocument();
    const summaryRegion = screen.getByRole("region", { name: "Workspace summary" });
    expect(within(summaryRegion).getAllByText("Unavailable").length).toBeGreaterThan(0);

    const summaryCalls = () =>
      fetchMock.mock.calls.filter(([input]) =>
        (input instanceof Request ? input.url : String(input)).includes("/api/dashboard/summary"),
      ).length;
    const before = summaryCalls();
    await user.click(screen.getByRole("button", { name: "Retry loading summary" }));
    expect(summaryCalls()).toBeGreaterThan(before);
  });

  it("shows an empty state when there is no revenue in the period", async () => {
    stubDashboard({ analytics: { ...analytics, revenueTrend: [] } });
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("No revenue data for this period.")).toBeInTheDocument();
  });

  it("opens the lease renewal wizard from an expiring lease action for managers", async () => {
    stubDashboard();
    const { user } = renderWithProviders(<Dashboard />, { auth: authState("Admin") });

    const inbox = await screen.findByRole("region", { name: "Action needed" });
    await user.click(await within(inbox).findByRole("button", { name: "Renew lease 1" }));

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    expect(within(dialog).getByRole("heading", { name: "Term & Dates" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Next term start date")).toHaveValue(
      isoDaysFromNow(10).slice(0, 10),
    );
  });

  it("lists pending rent, expiring leases, and urgent maintenance in Action Needed without extra list fetches", async () => {
    const fetchMock = stubDashboard();
    renderWithProviders(<Dashboard />);

    const inbox = screen.getByRole("region", { name: "Action needed" });
    expect(await within(inbox).findByText("Rent still to collect: $700.00")).toBeInTheDocument();
    expect(within(inbox).getByText("Pending rent")).toBeInTheDocument();
    expect(
      within(inbox).getByText("$500.00 collected toward $1,200.00 expected this month"),
    ).toBeInTheDocument();

    expect(
      within(inbox).getByRole("link", { name: /Lease #1 expires in 10 days/ }),
    ).toHaveAttribute("href", "/leases?edit=1");
    expect(within(inbox).getByText("Expiring soon")).toBeInTheDocument();

    expect(within(inbox).getByRole("link", { name: /#4 Burst pipe/ })).toHaveAttribute(
      "href",
      "/maintenance?edit=4",
    );
    expect(within(inbox).getByText("Urgent maintenance")).toBeInTheDocument();
    expect(within(inbox).getByRole("link", { name: /#5 Leaky faucet/ })).toBeInTheDocument();
    expect(within(inbox).queryByText(/Resolved leak/)).not.toBeInTheDocument();
    expect(within(inbox).getByText("4 open")).toBeInTheDocument();

    const urls = fetchMock.mock.calls.map(([input]) =>
      input instanceof Request ? input.url : String(input),
    );
    expect(urls.some((u) => u.includes("/api/leases") || u.includes("/api/maintenance"))).toBe(
      false,
    );
  });

  it("shows an all-clear state when there are no action items", async () => {
    stubDashboard({
      summary: { ...summary, actionLeases: [], actionMaintenance: [] },
      analytics: {
        ...analytics,
        collected: 1200,
        previousCollected: 1200,
        changePercent: 0,
        revenueTrend: [{ date: utcFirstOfMonth(), amount: 1200 }],
      },
    });
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    expect(screen.getByText("All clear")).toBeInTheDocument();
  });

  it("shows retry controls when action item and timeline requests fail", async () => {
    const fetchMock = stubDashboard({ summary: null });
    const { user } = renderWithProviders(<Dashboard />);

    expect(await screen.findByText("Some action items could not be loaded.")).toBeInTheDocument();
    expect(screen.getByText("Upcoming lease milestones could not be loaded.")).toBeInTheDocument();

    const summaryCalls = () =>
      fetchMock.mock.calls.filter(([input]) =>
        (input instanceof Request ? input.url : String(input)).includes("/api/dashboard/summary"),
      ).length;
    const before = summaryCalls();
    await user.click(screen.getByRole("button", { name: "Retry action items" }));
    expect(summaryCalls()).toBeGreaterThan(before);

    const beforeTimeline = summaryCalls();
    await user.click(screen.getByRole("button", { name: "Retry upcoming timeline" }));
    expect(summaryCalls()).toBeGreaterThan(beforeTimeline);
  });

  it("renders upcoming lease milestones in chronological order", async () => {
    stubDashboard();
    renderWithProviders(<Dashboard />);

    const timeline = screen.getByRole("region", { name: "Upcoming timeline" });
    expect(await within(timeline).findByRole("link", { name: "Lease #1 ends" })).toHaveAttribute(
      "href",
      "/leases?edit=1",
    );
    expect(within(timeline).getByRole("link", { name: "Lease #3 starts" })).toHaveAttribute(
      "href",
      "/leases?edit=3",
    );
    expect(within(timeline).getByRole("link", { name: "Lease #2 ends" })).toBeInTheDocument();

    const linkTexts = within(timeline)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(linkTexts).toEqual(["Lease #1 ends", "Lease #3 starts", "Lease #2 ends"]);
  });

  it("shows a zero-data onboarding card for a fresh portfolio", async () => {
    stubDashboard({
      summary: {
        properties: 0,
        tenants: 0,
        units: 0,
        occupiedUnits: 0,
        activeLeases: 0,
        openMaintenance: 0,
        totalPayments: 0,
        monthlyRent: 0,
        actionLeases: [],
        actionMaintenance: [],
      },
      analytics: {
        ...analytics,
        collected: 0,
        previousCollected: 0,
        changePercent: 0,
        occupancyRate: 0,
        leasesExpiringSoon: 0,
        maintenanceByStatus: [],
        revenueTrend: [{ date: utcFirstOfMonth(), amount: 0 }],
      },
    });
    renderWithProviders(<Dashboard />);

    expect(
      await screen.findByRole("heading", { name: "Set up your rental portfolio" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a property" })).toHaveAttribute(
      "href",
      "/properties",
    );
    expect(screen.getAllByRole("link", { name: "Add units" })[0]).toHaveAttribute("href", "/units");
    expect(screen.getByRole("link", { name: "Add tenants" })).toHaveAttribute("href", "/tenants");
    expect(await screen.findByText(/No units yet\./)).toBeInTheDocument();
    expect(screen.getByText("No maintenance requests yet")).toBeInTheDocument();
    expect(screen.getByText("No upcoming lease milestones")).toBeInTheDocument();
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  });

  it("reformats amounts and axis ticks when the currency changes", async () => {
    stubDashboard();
    renderWithProviders(<Dashboard />, { auth: authState("Admin") });

    const summaryRegion = screen.getByRole("region", { name: "Workspace summary" });
    expect(await within(summaryRegion).findByText("$4,500.00")).toBeInTheDocument();
    const inbox = screen.getByRole("region", { name: "Action needed" });
    expect(await within(inbox).findByText("Rent still to collect: $700.00")).toBeInTheDocument();

    expect(formatAxisCurrency(500, "USD")).toBe("$500");
    expect(formatAxisCurrency(5_000, "USD")).toBe("$5k");
    expect(formatAxisCurrency(1_200_000, "USD")).toBe("$1.2M");

    act(() => {
      setExchangeRates({ EUR: 0.92 }, { isLive: true });
      setCurrency("EUR");
    });

    expect(within(summaryRegion).getByText("€4,140.00")).toBeInTheDocument();
    expect(within(summaryRegion).getByText("of €1,104 expected rent")).toBeInTheDocument();
    expect(within(inbox).getByText("Rent still to collect: €644.00")).toBeInTheDocument();
    expect(
      within(inbox).getByText("€460.00 collected toward €1,104.00 expected this month"),
    ).toBeInTheDocument();
    expect(formatAxisCurrency(500, "EUR")).toBe("€460");
    expect(formatAxisCurrency(5_000, "EUR")).toBe("€5k");
    expect(formatAxisCurrency(1_200_000, "EUR")).toBe("€1.1M");
  });

  it("gates quick actions by role", () => {
    stubDashboard();
    const { unmount } = renderWithProviders(<Dashboard />, { auth: authState("Admin") });

    expect(screen.getByRole("link", { name: "Record Payment" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New Lease" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log Maintenance" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Invite Tenant" })).toBeInTheDocument();
    unmount();

    stubDashboard();
    renderWithProviders(<Dashboard />, { auth: authState("Staff") });
    expect(screen.queryByRole("link", { name: "Record Payment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New Lease" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log Maintenance" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Invite Tenant" })).not.toBeInTheDocument();
  });
});
