import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import LeaseDetailPage from "./LeaseDetailPage";
import { paged, postRequestBody, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";

const lease = {
  id: 12,
  code: "LSE-012",
  unitId: 4,
  tenantId: 7,
  propertyId: 2,
  propertyName: "Maple Court",
  unitNumber: "2A",
  tenantName: "Ada Lovelace",
  tenants: [
    { tenantId: 7, tenantName: "Ada Lovelace", role: 1 },
    { tenantId: 8, tenantName: "Grace Hopper", role: 2 },
  ],
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2027-12-31T00:00:00Z",
  monthlyRent: 1500,
  securityDeposit: 1500,
  isActive: true,
  storedIsActive: true,
  createdAtUtc: "2026-01-01T00:00:00Z",
};

const balance = {
  leaseId: 12,
  totalCharged: 1500,
  totalPaid: 500,
  balanceDue: 1000,
  overdueBalance: 0,
  creditBalance: 0,
};

const invoices = [
  {
    id: 101,
    code: "INV-101",
    leaseId: 12,
    type: 1,
    billingPeriodStart: "2026-01-01",
    billingPeriodEnd: "2026-01-31",
    dueDate: "2026-01-01T00:00:00Z",
    amount: 1500,
    amountPaid: 500,
    balanceDue: 1000,
    status: 2,
    isOverdue: false,
    description: "Jan rent",
    createdAtUtc: "2026-01-01T00:00:00Z",
    concurrencyStamp: "s1",
  },
];

const payments = [
  {
    id: 201,
    code: "PAY-201",
    leaseId: 12,
    paidOnUtc: "2026-01-05T00:00:00Z",
    amount: 500,
    method: 3,
    reference: "TX-1",
  },
];

const documents = [
  {
    id: 301,
    code: "DOC-301",
    leaseId: 12,
    tenantId: 7,
    propertyId: 2,
    unitId: 4,
    status: "Signed",
    version: 2,
    propertyName: "Maple Court",
    unitNumber: "2A",
    tenantName: "Ada Lovelace",
    tenantEmail: "ada@test.local",
    startDateUtc: "2026-01-01T00:00:00Z",
    endDateUtc: "2027-12-31T00:00:00Z",
    monthlyRent: 1500,
    securityDeposit: 1500,
    paymentDueDay: 1,
    termsText: "Standard",
    contentSha256: "abc",
    createdBy: "admin",
    createdAtUtc: "2026-01-02T00:00:00Z",
  },
];

function renderLeasePage(role: "Admin" | "Manager" | "Staff", route = "/leases/12") {
  return renderWithProviders(
    <Routes>
      <Route path="/leases/:id" element={<LeaseDetailPage />} />
    </Routes>,
    { auth: authState(role), route },
  );
}

describe("LeaseDetailPage", () => {
  it("renders lease code heading, co-tenant links, progressbar, and ledger running balance", async () => {
    stubApi({
      "/api/leases/12": lease,
      "/api/invoices/lease/12/balance": balance,
      "/api/invoices": paged(invoices),
      "/api/payments/lease/12": paged(payments),
      "/api/documents": paged(documents),
    });

    renderLeasePage("Admin");

    expect(await screen.findByRole("heading", { name: "Lease LSE-012" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Maple Court · Unit 2A/ })).toHaveAttribute(
      "href",
      "/properties/2",
    );
    expect(screen.getByRole("link", { name: /Ada Lovelace/ })).toHaveAttribute(
      "href",
      "/tenants/7",
    );
    expect(screen.getByRole("link", { name: /Grace Hopper/ })).toHaveAttribute(
      "href",
      "/tenants/8",
    );
    expect(screen.getByRole("progressbar", { name: "Lease term progress" })).toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Lease ledger" });
    expect(within(table).getByText("INV-101 · Rent")).toBeInTheDocument();
    expect(within(table).getByText("PAY-201 · Bank transfer")).toBeInTheDocument();
    expect(within(table).getAllByText("$1,500.00")).toHaveLength(2);
    expect(within(table).getByText("$1,000.00")).toBeInTheDocument();
    expect(screen.getByText(/DOC-301 · Version 2/)).toBeInTheDocument();
  });

  it("shows not-found card when lease returns 404", async () => {
    stubApi({});
    renderLeasePage("Admin", "/leases/999");

    expect(await screen.findByRole("heading", { name: "Lease not found" })).toBeInTheDocument();
  });

  it("allows Admin to record payment and issue charge with locked leaseId", async () => {
    const fetchMock = stubApi({
      "/api/leases/12": lease,
      "/api/invoices/lease/12/balance": balance,
      "/api/invoices": paged(invoices),
      "/api/payments/lease/12": paged(payments),
      "/api/documents": paged([]),
      "/api/payments": { id: 500, leaseId: 12, amount: 1500, method: 3 },
    });

    const { user } = renderLeasePage("Admin");
    await screen.findByRole("heading", { name: "Lease LSE-012" });

    await user.click(screen.getByRole("button", { name: "Record Payment" }));
    expect(screen.getByRole("dialog", { name: "Record payment" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save Payment" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Record payment" })).not.toBeInTheDocument(),
    );
    const body = await postRequestBody(fetchMock);
    expect(body).toMatchObject({ leaseId: 12, amount: 1500 });
  });

  it("hides management action buttons for Staff", async () => {
    stubApi({
      "/api/leases/12": lease,
      "/api/invoices/lease/12/balance": balance,
      "/api/invoices": paged(invoices),
      "/api/payments/lease/12": paged(payments),
      "/api/documents": paged(documents),
    });

    renderLeasePage("Staff");
    await screen.findByRole("heading", { name: "Lease LSE-012" });

    expect(screen.queryByRole("button", { name: "Record Payment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Charge" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit lease" })).not.toBeInTheDocument();
  });

  it("opens preview PDF in a new tab", async () => {
    const fakeTab = { opener: window as unknown, location: { href: "" }, close: vi.fn() };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(fakeTab as unknown as Window);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-pdf");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    stubApi({
      "/api/leases/12": lease,
      "/api/invoices/lease/12/balance": balance,
      "/api/invoices": paged([]),
      "/api/payments/lease/12": paged([]),
      "/api/documents/301/pdf": new Blob(["pdf"]),
      "/api/documents": paged(documents),
    });

    const { user } = renderLeasePage("Admin");
    await screen.findByRole("button", { name: "Preview PDF for agreement 301" });
    await user.click(screen.getByRole("button", { name: "Preview PDF for agreement 301" }));

    await waitFor(() => expect(fakeTab.location.href).toBe("blob:test-pdf"));
    expect(openSpy).toHaveBeenCalledWith("", "_blank");
  });

  it("shows not-found without fetching for a non-numeric id", async () => {
    const fetchMock = stubApi({});
    renderLeasePage("Admin", "/leases/not-a-number");

    expect(await screen.findByRole("heading", { name: "Lease not found" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows error state with retry when lease fetch fails with 500", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Server down" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    renderLeasePage("Admin");

    expect(
      await screen.findByRole("heading", { name: "Unable to load lease" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("renders voided invoices with Void badge and shows empty documents link", async () => {
    stubApi({
      "/api/leases/12": {
        ...lease,
        startDateUtc: "2099-01-01T00:00:00Z",
        endDateUtc: "2100-01-01T00:00:00Z",
      },
      "/api/invoices/lease/12/balance": balance,
      "/api/invoices": paged([{ ...invoices[0], status: 4, voidedAtUtc: "2026-01-02T00:00:00Z" }]),
      "/api/payments/lease/12": paged([]),
      "/api/documents": paged([]),
    });

    renderLeasePage("Admin");
    await screen.findByRole("heading", { name: "Lease LSE-012" });

    expect(screen.getByText(/Starts /)).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Lease ledger" });
    expect(within(table).getByText("Void")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage lease agreements" })).toHaveAttribute(
      "href",
      "/documents",
    );
  });

  it("allows Admin to submit Add Charge and shows PDF error alert on failure", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(raw, "http://localhost");
      const url = parsed.pathname;
      const method = (
        input instanceof Request ? input.method : (init?.method ?? "GET")
      ).toUpperCase();
      if (url === "/api/documents/301/pdf") {
        return new Response("fail", { status: 500 });
      }
      if (url === "/api/invoices" && method === "POST") {
        return new Response(JSON.stringify({ id: 99, leaseId: 12 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      const fixtures: Record<string, unknown> = {
        "/api/leases/12": {
          ...lease,
          startDateUtc: "2020-01-01T00:00:00Z",
          endDateUtc: "2021-01-01T00:00:00Z",
        },
        "/api/invoices/lease/12/balance": balance,
        "/api/invoices": paged([]),
        "/api/payments/lease/12": paged([]),
        "/api/documents": paged(documents),
      };
      const match = fixtures[url];
      return new Response(JSON.stringify(match ?? {}), {
        status: match ? 200 : 404,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderLeasePage("Admin");
    await screen.findByRole("heading", { name: "Lease LSE-012" });
    expect(screen.getByText(/Ended /)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add Charge" }));
    expect(screen.getByRole("dialog", { name: "Issue charge" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create Charge" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Issue charge" })).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: "Download PDF agreement 301" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The PDF could not be loaded.");
  });

  it("fetches all ledger pages when invoices span multiple pages", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const raw =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const parsed = new URL(raw, "http://localhost");
        if (parsed.pathname === "/api/leases/12") {
          return new Response(JSON.stringify(lease), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (parsed.pathname === "/api/invoices/lease/12/balance") {
          return new Response(JSON.stringify(balance), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (parsed.pathname === "/api/invoices") {
          const page = Number(parsed.searchParams.get("page") ?? "1");
          const item =
            page === 1
              ? { ...invoices[0], id: 1, code: "INV-001", amount: 100 }
              : {
                  ...invoices[0],
                  id: 2,
                  code: "INV-002",
                  dueDate: "2026-02-01T00:00:00Z",
                  amount: 50,
                };
          return new Response(JSON.stringify({ items: [item], page, pageSize: 200, total: 2 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (parsed.pathname === "/api/payments/lease/12") {
          return new Response(JSON.stringify(paged([])), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(paged([])), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    renderLeasePage("Admin");
    const table = await screen.findByRole("table", { name: "Lease ledger" });
    expect(within(table).getByText("INV-001 · Rent")).toBeInTheDocument();
    expect(within(table).getByText("INV-002 · Rent")).toBeInTheDocument();
    expect(within(table).getByText("$150.00")).toBeInTheDocument();
  });

  it("shows an error alert and retry button when lease agreements fail to load", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const raw =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const parsed = new URL(raw, "http://localhost");
        if (parsed.pathname === "/api/documents") {
          return new Response(JSON.stringify({ message: "Server error" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        const fixtures: Record<string, unknown> = {
          "/api/leases/12": lease,
          "/api/invoices/lease/12/balance": balance,
          "/api/invoices": paged([]),
          "/api/payments/lease/12": paged([]),
        };
        const match = fixtures[parsed.pathname];
        return new Response(JSON.stringify(match ?? {}), {
          status: match ? 200 : 404,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    renderLeasePage("Admin");
    expect(await screen.findByText("Failed to load lease agreements.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText("No lease agreement generated yet.")).not.toBeInTheDocument();
  });
});
