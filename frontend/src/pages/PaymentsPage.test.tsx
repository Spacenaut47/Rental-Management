import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import PaymentsPage from "./PaymentsPage";
import { paged, postRequestBody, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import { dialogClosed, property, tenant, unit, lease, payment } from "./pagesTestFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PaymentsPage", () => {
  it("filters, records, edits and deletes payments", async () => {
    const fetchMock = stubApi({
      "/api/payments/lease/1/total": 1250,
      "/api/payments/lease/1": paged([payment]),
      "/api/payments": paged([payment]),
      "/api/leases": paged([lease]),
    });
    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit payment 1" })).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "REF-1");
    expect(await screen.findByText("Search: REF-1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add payment" }));
    const recordDialog = await screen.findByRole("dialog", { name: "Record payment" });
    expect(recordDialog).toBeInTheDocument();
    await user.clear(within(recordDialog).getByLabelText("Amount (USD)"));
    await user.type(within(recordDialog).getByLabelText("Amount (USD)"), "450.25");
    await user.selectOptions(within(recordDialog).getByLabelText("Method"), "2");
    await user.type(within(recordDialog).getByLabelText("Reference (optional)"), "CARD-TEST");
    await user.click(within(recordDialog).getByRole("button", { name: "Record Payment" }));
    await dialogClosed();
    expect(await postRequestBody(fetchMock)).not.toHaveProperty("paidOnUtc");

    await user.click(screen.getByRole("button", { name: "Add payment" }));
    expect(await screen.findByRole("dialog", { name: "Record payment" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Paid on"), { target: { value: "2026-01-15" } });
    await user.click(screen.getByRole("button", { name: "Record Payment" }));
    await dialogClosed();
    expect(await postRequestBody(fetchMock)).toMatchObject({
      paidOnUtc: "2026-01-15T00:00:00Z",
    });

    await user.click(screen.getByRole("button", { name: "Edit payment 1" }));
    expect(await screen.findByRole("dialog", { name: "Edit payment" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Amount (USD)"));
    await user.type(screen.getByLabelText("Amount (USD)"), "275.50");
    await user.click(screen.getByRole("button", { name: "Save Payment" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Delete payment 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("opens a printable payment receipt for a payment", async () => {
    const enrichedPayment = {
      ...payment,
      code: "PAY-001",
      leaseCode: "LSE-001",
      propertyId: property.id,
      propertyName: property.name,
      unitNumber: unit.unitNumber,
      tenantName: `${tenant.firstName} ${tenant.lastName}`,
      tenantEmail: tenant.email,
    };
    stubApi({
      "/api/payments/lease/1/total": 1250,
      "/api/payments/lease/1": paged([enrichedPayment]),
      "/api/payments": paged([enrichedPayment]),
      "/api/leases": paged([lease]),
    });
    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Staff") });

    await user.click(await screen.findByRole("button", { name: "View Receipt" }));
    const dialog = await screen.findByRole("dialog", { name: "Payment Receipt" });
    expect(within(dialog).getByText("REC-1")).toBeInTheDocument();
    expect(within(dialog).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(within(dialog).getByText("ada@test.local")).toBeInTheDocument();
    expect(within(dialog).getByText("Alpha Property · Unit 2A")).toBeInTheDocument();
    expect(within(dialog).getByText("$1,250.00")).toBeInTheDocument();
    expect(within(dialog).getByText("Bank transfer")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Print Receipt" })).toBeInTheDocument();
  });

  it("switches leases from the payments header without opening filters", async () => {
    const secondLease = { ...lease, id: 2, unitId: 2, tenantId: 2 };
    const firstPayment = { ...payment, id: 1, leaseId: 1, reference: "LEASE-ONE" };
    const secondPayment = { ...payment, id: 2, leaseId: 2, reference: "LEASE-TWO" };
    stubApi({
      "/api/payments/lease/1/total": 100,
      "/api/payments/lease/2/total": 200,
      "leaseId=2": paged([secondPayment]),
      "/api/payments": paged([firstPayment]),
      "/api/leases": paged([lease, secondLease]),
    });
    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/LEASE-ONE/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Switch lease"), "2");

    expect(await screen.findByText("Payments for Lease #2")).toBeInTheDocument();
    expect(screen.getByText("Total paid: $200.00")).toBeInTheDocument();
  });
  it("renders enriched and unenriched payments and opens fallback receipt", async () => {
    const items = [
      {
        ...payment,
        code: "PAY-001",
        propertyId: 1,
        propertyName: "Alpha Property",
        unitNumber: "2A",
        tenantName: "Ada Lovelace",
        tenantEmail: "ada@test.local",
      },
      {
        ...payment,
        id: 2,
      },
    ];
    stubApi({
      "/api/leases": paged([lease]),
      "/api/payments/summary": { collected: 2500, pending: 500, overdue: 0, paymentCount: 2 },
      "/api/payments": paged(items),
      "/api/payments/lease/1/total": 2500,
      "/api/payments/lease/1": paged(items),
    });

    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByText(/PAY-001/)).toBeInTheDocument();
    expect(screen.getByText(/Payment #2/)).toBeInTheDocument();
    expect(screen.getByText("2 payments recorded")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /receipt/i })[1]);
    expect(await screen.findByRole("dialog", { name: /Payment receipt/i })).toBeInTheDocument();
  });

  it("filters by date range, clears active filter chips, and records a payment in portfolio mode", async () => {
    const fetchMock = stubApi({
      "/api/leases": paged([lease]),
      "/api/properties": paged([property]),
      "/api/tenants": paged([tenant]),
      "/api/payments/summary": { collected: 1250, pending: 0, overdue: 0, paymentCount: 1 },
      "/api/payments": paged([payment]),
    });

    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });
    expect(await screen.findByRole("button", { name: "Edit payment 1" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-12-31" } });
    expect(await screen.findByText("From: 2026-01-01")).toBeInTheDocument();
    expect(screen.getByText("To: 2026-12-31")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.queryByText("From: 2026-01-01")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add payment" }));
    const dialog = await screen.findByRole("dialog", { name: "Record payment" });
    await user.selectOptions(within(dialog).getByLabelText("Lease"), String(lease.id));
    await user.click(within(dialog).getByRole("button", { name: "Record Payment" }));
    await dialogClosed();
    expect(await postRequestBody(fetchMock)).toMatchObject({ leaseId: lease.id });
  });

  it("shows summary error and unavailable total when summary fails while keeping list usable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/api/payments/summary")) {
          return new Response(JSON.stringify({ message: "fail" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        const body = url.includes("/api/leases") ? paged([lease]) : paged([payment]);
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    expect(await screen.findByText("Failed to load payment summary.")).toBeInTheDocument();
    expect(screen.getByText("Total collected: Unavailable")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Edit payment 1" })).toBeInTheDocument();
  });

  it("switches to Invoices & Charges tab, issues a charge, and voids an open invoice", async () => {
    const invoice = {
      id: 101,
      leaseId: 1,
      type: 1,
      billingPeriodStart: "2026-06-01",
      billingPeriodEnd: "2026-06-30",
      dueDate: "2026-06-05",
      amount: 1500,
      allocatedAmount: 0,
      remainingAmount: 1500,
      status: 1,
      description: "June Rent",
      createdAtUtc: "2026-06-01T00:00:00Z",
      voidedAtUtc: null,
      concurrencyStamp: "stamp-1",
    };

    const api = stubApi({
      "/api/payments/summary": { totalAmount: 1500, count: 1 },
      "/api/payments": paged([payment]),
      "/api/leases": paged([lease]),
      "/api/invoices/lease/1/balance": {
        leaseId: 1,
        totalCharged: 1500,
        totalPaid: 0,
        outstandingBalance: 1500,
      },
      "/api/invoices": paged([invoice]),
      "POST /api/invoices/101/void": { ...invoice, status: 4 },
      "POST /api/invoices": { ...invoice, id: 102, amount: 75, description: "Late Fee" },
    });

    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("tab", { name: "Invoices & Charges" }));
    expect(await screen.findByText("June Rent")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Issue Charge" }));
    const dialog = await screen.findByRole("dialog");
    const amountInput = within(dialog).getByLabelText("Amount (USD)");
    await user.clear(amountInput);
    await user.type(amountInput, "75");
    await user.click(within(dialog).getByRole("button", { name: "Create Charge" }));

    expect(
      api.mock.calls.some(
        ([input]) =>
          (input as Request).method === "POST" && (input as Request).url.includes("/api/invoices"),
      ),
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: "Void" }));
    expect(
      api.mock.calls.some(
        ([input]) =>
          (input as Request).method === "POST" &&
          (input as Request).url.includes("/api/invoices/101/void"),
      ),
    ).toBe(true);
  });

  it("clears selected invoice when payment lease changes in portfolio mode", async () => {
    const lease2 = { ...lease, id: 2, unitId: 2 };
    const inv1 = {
      id: 101,
      leaseId: 1,
      type: 1,
      billingPeriodStart: "2026-06-01",
      billingPeriodEnd: "2026-06-30",
      dueDate: "2026-06-05",
      amount: 1500,
      allocatedAmount: 0,
      remainingAmount: 1500,
      balanceDue: 1500,
      status: 1,
      description: "Lease 1 Rent",
      createdAtUtc: "2026-06-01T00:00:00Z",
      voidedAtUtc: null,
      concurrencyStamp: "s1",
    };

    stubApi({
      "/api/payments/summary": { totalAmount: 0, count: 0 },
      "/api/payments": paged([]),
      "/api/leases": paged([lease, lease2]),
      "/api/invoices": paged([inv1]),
    });

    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });
    await user.click(await screen.findByRole("button", { name: "Add payment" }));

    const dialog = await screen.findByRole("dialog", { name: "Record payment" });
    const invoiceSelect = within(dialog).getByLabelText("Apply to invoice (optional)");
    await user.selectOptions(invoiceSelect, "101");
    expect(invoiceSelect).toHaveValue("101");

    await user.selectOptions(within(dialog).getByLabelText("Lease"), "2");
    expect(within(dialog).getByLabelText("Apply to invoice (optional)")).toHaveValue("0");
  });

  it("loads open-only invoices with selector pagination when more than 50 exist", async () => {
    const inv1 = {
      id: 201,
      leaseId: 1,
      type: 1,
      billingPeriodStart: "2026-06-01",
      billingPeriodEnd: "2026-06-30",
      dueDate: "2026-06-05",
      amount: 1500,
      allocatedAmount: 0,
      remainingAmount: 1500,
      balanceDue: 1500,
      status: 1,
      description: "Invoice 201",
      createdAtUtc: "2026-06-01T00:00:00Z",
      voidedAtUtc: null,
      concurrencyStamp: "s1",
    };

    const api = stubApi({
      "/api/payments/summary": { totalAmount: 0, count: 0 },
      "/api/payments": paged([]),
      "/api/leases": paged([lease]),
      "/api/invoices": { items: [inv1], page: 1, pageSize: 50, total: 60 },
    });

    const { user } = renderWithProviders(<PaymentsPage />, { auth: authState("Admin") });
    await user.click(await screen.findByRole("button", { name: "Add payment" }));
    const dialog = await screen.findByRole("dialog", { name: "Record payment" });

    expect(
      await within(dialog).findByRole("button", { name: "Next invoices" }),
    ).toBeInTheDocument();
    expect(api.mock.calls.some(([input]) => (input as Request).url.includes("openOnly=true"))).toBe(
      true,
    );

    await user.click(within(dialog).getByRole("button", { name: "Next invoices" }));
    expect(
      api.mock.calls.some(
        ([input]) =>
          (input as Request).url.includes("openOnly=true") &&
          (input as Request).url.includes("page=2"),
      ),
    ).toBe(true);
  });
});
