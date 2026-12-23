import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import LeasesPage from "./LeasesPage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import { dialogClosed, requestUrl, selectFilter, tenant, unit, lease } from "./pagesTestFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LeasesPage", () => {
  it("filters, creates, edits and deletes leases", async () => {
    stubApi({
      "/api/leases": paged([lease]),
      "/api/tenants": paged([tenant]),
      "/api/units": paged([unit]),
    });
    const { user } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit lease 1" })).toBeInTheDocument();

    await selectFilter(user, "Unit", "#1 — 2A");
    await selectFilter(user, "Tenant", "Ada Lovelace");
    await selectFilter(user, "Status", "Active");
    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Ada");
    expect(screen.getByText("Unit: #1 — 2A")).toBeInTheDocument();
    expect(screen.getByText("Tenant: Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Status: Active")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add lease" }));
    expect(await screen.findByRole("dialog", { name: "Create lease" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create Lease" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit lease 1" }));
    expect(await screen.findByRole("dialog", { name: "Edit lease" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Monthly Rent (USD)"));
    await user.type(screen.getByLabelText("Monthly Rent (USD)"), "4321");
    await user.click(screen.getByRole("button", { name: "Save Lease" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete lease 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });
  it("toggles a lease inline with its current fields", async () => {
    const fetchMock = stubApi({
      "/api/leases": paged([lease]),
      "/api/tenants": paged([tenant]),
      "/api/units": paged([unit]),
    });
    const { user, store } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Deactivate lease 1" }));

    await waitFor(() => {
      expect(
        store
          .getState()
          .toasts.some((toast) => toast.message.toLowerCase() === "lease deactivated"),
      ).toBe(true);
    });

    const toggle = fetchMock.mock.calls.find(
      ([input]) =>
        (input as Request).method === "POST" &&
        requestUrl(input).includes("/api/leases/1/toggle-active"),
    );
    expect(toggle).toBeDefined();
  });

  it("toggles a future lease from its stored flag, not the computed window flag", async () => {
    // Regression: isActive is computed from the date window, so a future
    // lease that is stored-active reports isActive=false. The toggle (and
    // the badge) must read storedIsActive, otherwise the button re-sends
    // `true` forever and the badge never changes.
    const futureLease = {
      ...lease,
      startDateUtc: "2099-01-01T00:00:00Z",
      endDateUtc: "2099-12-31T00:00:00Z",
      isActive: false,
      storedIsActive: true,
    };
    let stored = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(raw, "http://localhost");
      const url = parsed.pathname + parsed.search;
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      if (url.startsWith("/api/leases/1/toggle-active")) {
        stored = false;
        return json({ ...futureLease, storedIsActive: stored });
      }
      if (url.startsWith("/api/leases"))
        return json(paged([{ ...futureLease, storedIsActive: stored }]));
      if (url.startsWith("/api/tenants")) return json(paged([tenant]));
      if (url.startsWith("/api/units")) return json(paged([unit]));
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { user, store } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    const table = screen.getByRole("table", { name: "Leases" });

    // Stored-active but not yet started: badge says Scheduled, not Inactive.
    expect(await within(table).findByText("Scheduled")).toBeInTheDocument();
    expect(within(table).queryByText("Active")).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Deactivate lease 1" }));

    await waitFor(() => {
      expect(
        store
          .getState()
          .toasts.some((toast) => toast.message.toLowerCase() === "lease deactivated"),
      ).toBe(true);
    });

    // The badge visibly changes after the toggle.
    expect(await within(table).findByText("Inactive")).toBeInTheDocument();
    expect(within(table).queryByText("Scheduled")).not.toBeInTheDocument();

    const toggle = fetchMock.mock.calls.find(
      ([input]) =>
        (input as Request).method === "POST" &&
        requestUrl(input).includes("/api/leases/1/toggle-active"),
    );
    expect(toggle).toBeDefined();
  });

  it("shows an expired badge for a stored-active lease past its end date", async () => {
    const expiredLease = {
      ...lease,
      startDateUtc: "2020-01-01T00:00:00Z",
      endDateUtc: "2020-12-31T00:00:00Z",
      isActive: false,
      storedIsActive: true,
    };
    stubApi({
      "/api/leases": paged([expiredLease]),
      "/api/tenants": paged([tenant]),
      "/api/units": paged([unit]),
    });
    renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    expect(await screen.findByText("Expired")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deactivate lease 1" })).toBeInTheDocument();
  });
  it("renders enriched lease codes/links and plain-text fallbacks when lookup lists are empty", async () => {
    stubApi({
      "/api/leases": paged([
        {
          ...lease,
          code: "LSE-001",
          propertyId: 1,
          propertyName: "Alpha Property",
          unitNumber: "2A",
          tenantName: "Ada Lovelace",
        },
        {
          ...lease,
          id: 2,
          unitId: 99,
          tenantId: 99,
        },
      ]),
      "/api/units": paged([]),
      "/api/tenants": paged([]),
    });

    renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/LSE-001/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByText(/Unit #99/)).toBeInTheDocument();
  });
});

function stubLeasesPage() {
  return stubApi({
    "/api/leases": paged([{ ...lease, id: 7, unitId: 11, tenantId: 3 }]),
    "/api/tenants": paged([{ ...tenant, id: 3 }]),
    "/api/units": paged([{ ...unit, id: 11, unitNumber: "1A" }]),
    "/api/documents": paged([]),
  });
}

describe("LeasesPage renewal action", () => {
  it("launches the renewal wizard from a Manager row action", async () => {
    stubLeasesPage();
    const { user } = renderWithProviders(<LeasesPage />, {
      auth: authState("Manager"),
    });

    const renew = await screen.findByRole("button", { name: "Renew lease 7" });
    await user.click(renew);

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    expect(within(dialog).getByRole("heading", { name: "Term & Dates" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Next term start date")).toHaveValue("2026-12-31");
    expect(within(dialog).getByLabelText("Next term end date")).toHaveValue("2027-12-30");
  });

  it("hides the renewal action from Staff", async () => {
    stubLeasesPage();
    renderWithProviders(<LeasesPage />, { auth: authState("Staff") });

    expect(await screen.findByRole("table", { name: "Leases" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Renew lease 7" })).not.toBeInTheDocument();
  });

  it("renders a term progress bar and expiring-soon badge for leases ending within 30 days", async () => {
    const now = Date.now();
    const soonEnd = new Date(now + 10 * 24 * 3600 * 1000).toISOString();
    const pastStart = new Date(now - 300 * 24 * 3600 * 1000).toISOString();
    stubApi({
      "/api/leases": paged([
        {
          ...lease,
          id: 7,
          startDateUtc: pastStart,
          endDateUtc: soonEnd,
          isActive: true,
          storedIsActive: true,
        },
      ]),
      "/api/units": paged([unit]),
      "/api/tenants": paged([tenant]),
    });

    renderWithProviders(<LeasesPage />, { auth: authState("Manager") });

    expect(
      await screen.findByRole("progressbar", { name: "Lease 7 term progress" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Expiring in \d+d/)).toBeInTheDocument();
  });

  it("supports adding a co-tenant with role selection when creating a lease", async () => {
    const coTenant = {
      ...tenant,
      id: 4,
      firstName: "Grace",
      lastName: "Hopper",
      email: "grace@example.com",
    };
    const coTenant2 = {
      ...tenant,
      id: 5,
      firstName: "Alan",
      lastName: "Turing",
      email: "alan@example.com",
    };
    const api = stubApi({
      "/api/leases": paged([]),
      "/api/units": paged([unit]),
      "/api/tenants": paged([tenant, coTenant, coTenant2]),
      "POST /api/leases": { ...lease, id: 22 },
    });

    const { user } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Add lease" }));
    const dialog = await screen.findByRole("dialog", { name: "Create lease" });
    await user.click(within(dialog).getByRole("button", { name: "Add co-tenant" }));

    const coTenantSelect = within(dialog).getByLabelText("Co-tenant 1");
    const roleSelect = within(dialog).getByLabelText("Co-tenant 1 role");
    await user.selectOptions(coTenantSelect, "4");
    await user.selectOptions(roleSelect, "2");

    await user.click(within(dialog).getByRole("button", { name: "Add co-tenant" }));
    expect(within(dialog).getByLabelText("Co-tenant 2")).toBeInTheDocument();
    // Co-tenant 2 must exclude tenant 4 already chosen in row 1
    expect(
      within(within(dialog).getByLabelText("Co-tenant 2")).queryByRole("option", {
        name: /Grace Hopper/,
      }),
    ).not.toBeInTheDocument();
    const removeButtons = within(dialog).getAllByRole("button", { name: "Remove" });
    await user.click(removeButtons[1]);
    expect(within(dialog).queryByLabelText("Co-tenant 2")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Create Lease" }));
    expect(
      api.mock.calls.some(
        ([input]) =>
          (input as Request).method === "POST" && requestUrl(input).includes("/api/leases"),
      ),
    ).toBe(true);
  });

  it("keeps second co-tenant DOM node stable when first co-tenant is promoted to primary", async () => {
    const coTenant = {
      ...tenant,
      id: 4,
      firstName: "Grace",
      lastName: "Hopper",
      email: "grace@example.com",
    };
    const coTenant2 = {
      ...tenant,
      id: 5,
      firstName: "Alan",
      lastName: "Turing",
      email: "alan@example.com",
    };
    stubApi({
      "/api/leases": paged([]),
      "/api/units": paged([unit]),
      "/api/tenants": paged([tenant, coTenant, coTenant2]),
    });

    const { user } = renderWithProviders(<LeasesPage />, { auth: authState("Admin") });
    await user.click(await screen.findByRole("button", { name: "Add lease" }));
    const dialog = await screen.findByRole("dialog", { name: "Create lease" });

    await user.click(within(dialog).getByRole("button", { name: "Add co-tenant" }));
    await user.click(within(dialog).getByRole("button", { name: "Add co-tenant" }));

    const row2SelectBefore = within(dialog).getByLabelText("Co-tenant 2");
    expect(row2SelectBefore).toHaveValue("5");

    // Promote first co-tenant (id 4) to Primary Tenant
    await user.selectOptions(within(dialog).getByLabelText("Primary Tenant"), "4");

    const row1SelectAfter = within(dialog).getByLabelText("Co-tenant 1");
    expect(row1SelectAfter).toHaveValue("5");
    expect(row1SelectAfter).toBe(row2SelectBefore);
  });
});
