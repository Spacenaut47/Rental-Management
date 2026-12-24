import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { AddChargeDrawer, NewLeaseDrawer, RecordPaymentDrawer } from "./QuickCreateDrawers";
import { paged, postRequestBody, stubApi } from "../../test/apiStub";
import { authState, renderWithProviders } from "../../test/utils";

const sampleLeases = [
  {
    id: 12,
    code: "LSE-012",
    unitId: 2,
    unitNumber: "2B",
    tenantId: 5,
    startDateUtc: "2026-01-01T00:00:00Z",
    endDateUtc: "2026-12-31T00:00:00Z",
    monthlyRent: 1450,
    securityDeposit: 1450,
    isActive: true,
    storedIsActive: true,
    createdAtUtc: "2026-01-01T00:00:00Z",
  },
];

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="route">{loc.pathname}</div>;
}

describe("QuickCreateDrawers", () => {
  it("RecordPaymentDrawer locks lease, applies open invoice balance, and submits", async () => {
    const fetchMock = stubApi({
      "/api/invoices?": paged([
        {
          id: 9,
          code: "INV-009",
          leaseId: 12,
          type: 1,
          billingPeriodStart: "2026-02-01",
          billingPeriodEnd: "2026-02-28",
          dueDate: "2026-02-01T00:00:00Z",
          amount: 1450,
          amountPaid: 450,
          balanceDue: 1000,
          status: 2,
          isOverdue: false,
          createdAtUtc: "2026-02-01T00:00:00Z",
          concurrencyStamp: "c1",
        },
      ]),
      "/api/payments": { id: 44, leaseId: 12, amount: 1000, method: 3 },
    });
    const onClose = vi.fn();

    const { user } = renderWithProviders(
      <RecordPaymentDrawer
        open
        onClose={onClose}
        leases={sampleLeases}
        defaultLeaseId={12}
        lockLease
      />,
      { auth: authState("Admin") },
    );

    expect(screen.getByText(/LSE-012/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /INV-009/ })).toBeInTheDocument(),
    );

    await user.selectOptions(screen.getByLabelText("Apply to invoice (optional)"), "9");
    expect(screen.getByLabelText("Amount (USD)")).toHaveValue(1000);

    await user.click(screen.getByRole("button", { name: "Save Payment" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const body = await postRequestBody(fetchMock);
    expect(body).toMatchObject({ leaseId: 12, invoiceId: 9, amount: 1000 });
  });

  it("AddChargeDrawer pre-fills locked lease and submits invoice", async () => {
    const fetchMock = stubApi({
      "/api/invoices": { id: 10, leaseId: 12, amount: 1450 },
    });
    const onClose = vi.fn();

    const { user } = renderWithProviders(
      <AddChargeDrawer
        open
        onClose={onClose}
        leases={sampleLeases}
        defaultLeaseId={12}
        lockLease
      />,
      { auth: authState("Manager") },
    );

    expect(screen.getByText(/LSE-012/)).toBeInTheDocument();
    expect(screen.getByLabelText("Amount (USD)")).toHaveValue(1450);

    await user.type(screen.getByLabelText("Description (optional)"), "Late fee");
    await user.click(screen.getByRole("button", { name: "Create Charge" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const body = await postRequestBody(fetchMock);
    expect(body).toMatchObject({ leaseId: 12, amount: 1450, description: "Late fee" });
  });

  it("NewLeaseDrawer pre-fills unit, rent, and tenant, then navigates to the new lease hub", async () => {
    const fetchMock = stubApi({
      "/api/units": paged([
        {
          id: 1,
          propertyId: 7,
          unitNumber: "1A",
          bedrooms: 1,
          bathrooms: 1,
          rent: 900,
          sizeSqFt: 500,
          isOccupied: true,
        },
        {
          id: 2,
          propertyId: 7,
          unitNumber: "2B",
          bedrooms: 2,
          bathrooms: 1,
          rent: 1650,
          sizeSqFt: 850,
          isOccupied: false,
        },
      ]),
      "/api/tenants": paged([
        { id: 5, firstName: "Ada", lastName: "Lovelace", email: "ada@test.local" },
      ]),
      "/api/leases": { id: 77, unitId: 2, tenantId: 5 },
    });
    const onClose = vi.fn();

    const { user } = renderWithProviders(
      <>
        <LocationProbe />
        <Routes>
          <Route
            path="*"
            element={
              <NewLeaseDrawer open onClose={onClose} defaultPropertyId={7} defaultTenantId={5} />
            }
          />
        </Routes>
      </>,
      { auth: authState("Admin"), route: "/properties/7" },
    );

    await waitFor(() => expect(screen.getByLabelText("Unit")).toHaveValue("2"));
    expect(screen.getByLabelText("Primary Tenant")).toHaveValue("5");
    expect(screen.getByLabelText("Monthly Rent (USD)")).toHaveValue(1650);

    await user.click(screen.getByRole("button", { name: "Create Lease" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.getByTestId("route")).toHaveTextContent("/leases/77");
    const body = await postRequestBody(fetchMock);
    expect(body).toMatchObject({ unitId: 2, tenantId: 5, monthlyRent: 1650 });
  });

  it("RecordPaymentDrawer switches unlocked lease, sends past paidOnUtc, and shows API errors", async () => {
    const secondLease = {
      ...sampleLeases[0],
      id: 13,
      code: "LSE-013",
      monthlyRent: 1800,
      unitNumber: "3C",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const raw =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (raw.includes("/api/invoices")) {
          return new Response(JSON.stringify(paged([])), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ message: "Payment rejected" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const { user } = renderWithProviders(
      <RecordPaymentDrawer
        open
        onClose={vi.fn()}
        leases={[sampleLeases[0], secondLease]}
        defaultLeaseId={12}
      />,
      { auth: authState("Admin") },
    );

    await user.selectOptions(screen.getByLabelText("Lease"), "13");
    expect(screen.getByLabelText("Amount (USD)")).toHaveValue(1800);

    await user.clear(screen.getByLabelText("Paid on"));
    await user.type(screen.getByLabelText("Paid on"), "2026-01-15");
    await user.type(screen.getByLabelText("Reference (optional)"), "CHK-1");
    await user.type(screen.getByLabelText("Notes (optional)"), "Partial");
    await user.click(screen.getByRole("button", { name: "Save Payment" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Payment rejected");
  });

  it("AddChargeDrawer switches unlocked lease and shows API errors", async () => {
    const secondLease = {
      ...sampleLeases[0],
      id: 13,
      code: "LSE-013",
      monthlyRent: 1900,
      unitNumber: "3C",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Charge rejected" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    const { user } = renderWithProviders(
      <AddChargeDrawer
        open
        onClose={vi.fn()}
        leases={[sampleLeases[0], secondLease]}
        defaultLeaseId={12}
      />,
      { auth: authState("Admin") },
    );

    await user.selectOptions(screen.getByLabelText("Lease"), "13");
    expect(screen.getByLabelText("Amount (USD)")).toHaveValue(1900);
    await user.click(screen.getByRole("button", { name: "Create Charge" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Charge rejected");
  });

  it("NewLeaseDrawer preserves manually edited rent and shows API errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const raw =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (raw.includes("/api/units")) {
          return new Response(
            JSON.stringify(
              paged([
                {
                  id: 1,
                  propertyId: 7,
                  unitNumber: "1A",
                  bedrooms: 1,
                  bathrooms: 1,
                  rent: 900,
                  sizeSqFt: 500,
                  isOccupied: false,
                },
                {
                  id: 2,
                  propertyId: 7,
                  unitNumber: "2B",
                  bedrooms: 2,
                  bathrooms: 1,
                  rent: 1650,
                  sizeSqFt: 850,
                  isOccupied: false,
                },
              ]),
            ),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (raw.includes("/api/tenants")) {
          return new Response(
            JSON.stringify(
              paged([{ id: 5, firstName: "Ada", lastName: "Lovelace", email: "ada@test.local" }]),
            ),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ message: "Overlap conflict" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const { user } = renderWithProviders(
      <NewLeaseDrawer open onClose={vi.fn()} defaultPropertyId={7} />,
      { auth: authState("Admin") },
    );

    await waitFor(() => expect(screen.getByLabelText("Unit")).toHaveValue("1"));
    await user.selectOptions(screen.getByLabelText("Unit"), "2");
    expect(screen.getByLabelText("Monthly Rent (USD)")).toHaveValue(1650);

    await user.clear(screen.getByLabelText("Monthly Rent (USD)"));
    await user.type(screen.getByLabelText("Monthly Rent (USD)"), "1700");
    await user.click(screen.getByRole("button", { name: "Create Lease" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Overlap conflict");
  });

  it("AddChargeDrawer defaults Period end after Period start even on the 1st of a month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 1, 12, 0, 0));
    try {
      renderWithProviders(
        <AddChargeDrawer
          open
          onClose={vi.fn()}
          leases={sampleLeases}
          defaultLeaseId={12}
          lockLease
        />,
        { auth: authState("Admin") },
      );

      expect(screen.getByLabelText("Period start")).toHaveValue("2026-05-01");
      expect(screen.getByLabelText("Period end")).toHaveValue("2026-06-01");
    } finally {
      vi.useRealTimers();
    }
  });

  it("NewLeaseDrawer loads prefilled tenant by ID when omitted from the first 200 tenants", async () => {
    stubApi({
      "/api/units": paged([
        {
          id: 2,
          propertyId: 7,
          unitNumber: "2B",
          bedrooms: 2,
          bathrooms: 1,
          rent: 1650,
          sizeSqFt: 850,
          isOccupied: false,
        },
      ]),
      "/api/tenants/99": {
        id: 99,
        firstName: "Grace",
        lastName: "Hopper",
        email: "grace@test.local",
      },
      "/api/tenants": paged([
        { id: 5, firstName: "Ada", lastName: "Lovelace", email: "ada@test.local" },
      ]),
    });

    renderWithProviders(
      <NewLeaseDrawer open onClose={vi.fn()} defaultPropertyId={7} defaultTenantId={99} />,
      { auth: authState("Admin") },
    );

    await waitFor(() => expect(screen.getByLabelText("Primary Tenant")).toHaveValue("99"));
    expect(screen.getByRole("option", { name: /Grace Hopper/ })).toBeInTheDocument();
  });

  it("NewLeaseDrawer blocks submission while prefilled tenant lookup is pending and enables once loaded", async () => {
    let resolveTenant!: (res: Response) => void;
    const tenantPromise = new Promise<Response>((resolve) => {
      resolveTenant = resolve;
    });
    let submittedLeaseBody = "";
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (url.includes("/api/tenants/99")) {
        return tenantPromise;
      }
      if (url.includes("/api/units")) {
        return new Response(
          JSON.stringify(
            paged([
              {
                id: 2,
                propertyId: 7,
                unitNumber: "2B",
                bedrooms: 2,
                bathrooms: 1,
                rent: 1650,
                sizeSqFt: 850,
                isOccupied: false,
              },
            ]),
          ),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/leases") && method === "POST") {
        submittedLeaseBody =
          typeof init?.body === "string"
            ? init.body
            : input instanceof Request
              ? await input.clone().text()
              : "";
        return new Response(JSON.stringify({ id: 42 }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify(
          paged([{ id: 5, firstName: "Ada", lastName: "Lovelace", email: "ada@test.local" }]),
        ),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(
      <NewLeaseDrawer open onClose={vi.fn()} defaultPropertyId={7} defaultTenantId={99} />,
      { auth: authState("Admin") },
    );

    expect(await screen.findByRole("status")).toHaveTextContent("Loading prefilled selection");
    expect(screen.getByRole("button", { name: "Create Lease" })).toBeDisabled();

    resolveTenant(
      new Response(
        JSON.stringify({
          id: 99,
          firstName: "Grace",
          lastName: "Hopper",
          email: "grace@test.local",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await waitFor(() => expect(screen.getByLabelText("Primary Tenant")).toHaveValue("99"));
    const submitBtn = screen.getByRole("button", { name: "Create Lease" });
    await waitFor(() => expect(submitBtn).toBeEnabled());
    await user.click(submitBtn);

    await waitFor(() => {
      expect(submittedLeaseBody).toBeTruthy();
      expect(JSON.parse(submittedLeaseBody)).toMatchObject({ tenantId: 99 });
    });
  });

  it("NewLeaseDrawer blocks submission on failed prefilled tenant lookup and recovers on Retry", async () => {
    let tenantAttempts = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/tenants/99")) {
        tenantAttempts += 1;
        if (tenantAttempts === 1) {
          return new Response(JSON.stringify({ message: "Lookup failed" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({
            id: 99,
            firstName: "Grace",
            lastName: "Hopper",
            email: "grace@test.local",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/units")) {
        return new Response(
          JSON.stringify(
            paged([
              {
                id: 2,
                propertyId: 7,
                unitNumber: "2B",
                bedrooms: 2,
                bathrooms: 1,
                rent: 1650,
                sizeSqFt: 850,
                isOccupied: false,
              },
            ]),
          ),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify(
          paged([{ id: 5, firstName: "Ada", lastName: "Lovelace", email: "ada@test.local" }]),
        ),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(
      <NewLeaseDrawer open onClose={vi.fn()} defaultPropertyId={7} defaultTenantId={99} />,
      { auth: authState("Admin") },
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Lookup failed");
    expect(screen.getByRole("button", { name: "Create Lease" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(screen.getByLabelText("Primary Tenant")).toHaveValue("99"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Create Lease" })).toBeEnabled());
  });
});
